/**
 * The commercial follow-up must never use silence as a price signal. This test
 * seeds an 18-hour-old proposal and checks that the only message sent is the
 * neutral doubt reminder, without a lower-price offer.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';

const sendReplyMock = vi.hoisted(() => vi.fn());

vi.mock('../../src/replies/sender', () => ({
  pickAdapter: () => ({ sendReply: (...args: unknown[]) => sendReplyMock(...args) }),
}));

import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo, type Offer } from '../../src/commerce/repo';
import { runCommercialFollowups } from '../../src/commerce/followup';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import type { Env } from '../../src/env';

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let env: Env;
let repo: CommerceRepo;

const senior: Omit<Offer, 'updated_at'> = {
  id: 'consulta-senior',
  name: 'Consulta o sesión regular',
  category: 'Senior',
  description: 'Espacio para conversar con un psicólogo.',
  modality: 'Presencial',
  sessions: 1,
  includes_report: 0,
  price_minor: 9000,
  advance_minor: 5000,
  terms: 'La fecha se confirma por coordinación humana.',
  source: 'Test',
  active: 1,
  conflict: 0,
  valid_until: null,
  audiences: 'children,adolescents,adults',
};

beforeAll(async () => {
  mf = await createTestMiniflare();
  env = {
    DB: await mf.getD1Database('DB'),
    BOT_NAME: 'Asistente',
    BUSINESS_NAME: 'Senses',
    BOT_TIER: 'pro',
    BOT_LANGUAGE: 'es',
    BUFFER_SECONDS: '8',
    BUSINESS_TIMEZONE: 'UTC',
    DASHBOARD_PASSWORD: 'secret123',
    KB: { deleteByIds: vi.fn(), upsert: vi.fn() },
    AI: { run: vi.fn(async () => ({ data: [[0.1]] })) },
  } as unknown as Env;
  repo = new CommerceRepo(env);
});

afterAll(async () => {
  await mf.dispose();
});

beforeEach(async () => {
  vi.useRealTimers();
  sendReplyMock.mockReset().mockResolvedValue(undefined);
  for (const table of [
    'followup_sends',
    'commercial_payments',
    'commercial_quotes',
    'commercial_offers',
    'communication_preferences',
    'tickets',
    'leads',
    'messages',
    'settings',
  ]) {
    await repo.db.run(`DELETE FROM ${table}`);
  }
  await repo.save(senior);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Follow-up comercial', () => {
  it('tras silencio recuerda la duda sin ofrecer una tarifa menor', async () => {
    const now = Date.UTC(2026, 11, 8, 12, 0, 0);
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const conversation = await new ConversationsRepo(repo.db).getOrCreate(
      'zernio',
      'followup-silencio',
      'Paciente de prueba',
    );
    const offer = (await repo.get('consulta-senior'))!;
    const quoteId = crypto.randomUUID();
    const quoteAt = now - 20 * 60 * 60_000;
    const snapshot = {
      offerId: offer.id,
      name: offer.name,
      category: offer.category,
      currency: 'PEN',
      priceMinor: 9000,
      advanceMinor: 5000,
      balanceMinor: 4000,
    };
    await repo.db.run(
      'INSERT INTO commercial_quotes(id,conversation_id,offer_id,offer_version,snapshot,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',
      [quoteId, conversation.id, offer.id, offer.updated_at, JSON.stringify(snapshot), quoteAt, quoteAt + 24 * 60 * 60_000],
    );
    const messages = new MessagesRepo(repo.db);
    await messages.append(conversation.id, 'user', 'Es la primera vez', {
      createdAt: now - 19.5 * 60 * 60_000,
    });
    await messages.append(
      conversation.id,
      'assistant',
      'Consulta o sesión regular. Precio total: S/ 90.00. Adelanto: S/ 50.00. Saldo: S/ 40.00.',
      { createdAt: now - 19 * 60 * 60_000 },
    );
    await repo.db.run(
      'INSERT INTO communication_preferences(conversation_id,promotional_opt_in,evidence,updated_at) VALUES(?,1,?,?)',
      [conversation.id, 'Autorización promocional de prueba', now],
    );
    await repo.db.run(
      "UPDATE conversations SET metadata=json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.commercialAdvice',json('{\"visit\":\"new\"}')) WHERE id=?",
      [conversation.id],
    );

    const result = await runCommercialFollowups(env, now, 6, 30);
    expect(result).toEqual({ sent: 1, skipped: 0, errors: 0 });
    expect(sendReplyMock).toHaveBeenCalledTimes(1);

    const payload = sendReplyMock.mock.calls[0][0] as { chunks: string[] };
    const text = payload.chunks.join('\n');
    expect(text).toContain('duda');
    expect(text).not.toMatch(/menor precio|menor costo|más económico|mas economico|S\/\s*80/i);
  });
});
