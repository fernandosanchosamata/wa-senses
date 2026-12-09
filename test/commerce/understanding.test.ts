import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';

const generateObjectMock = vi.hoisted(() => vi.fn());

vi.mock('ai', () => ({
  generateObject: (...args: unknown[]) => generateObjectMock(...args),
}));

vi.mock('../../src/llm/provider', () => ({
  createModel: () => ({ model: {}, modelId: 'test-model' }),
  llmCredentialValues: () => [],
}));

import { createTestMiniflare } from '../helpers/miniflareSetup';
import { Db } from '../../src/db/client';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { understandConversation } from '../../src/commerce/understanding';
import { advice } from '../../src/commerce/advice';
import type { Env } from '../../src/env';

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let env: Env;
let db: Db;
let conv: string;
let messageId: string;

beforeAll(async () => {
  mf = await createTestMiniflare();
  env = {
    DB: await mf.getD1Database('DB'),
    BOT_NAME: 'Asistente',
    BUSINESS_NAME: 'Senses',
    BOT_TIER: 'pro',
    BOT_LANGUAGE: 'es',
    BUFFER_SECONDS: '8',
  } as unknown as Env;
  db = new Db(env.DB);
});

afterAll(async () => {
  await mf.dispose();
});

beforeEach(async () => {
  generateObjectMock.mockReset();
  for (const table of ['messages', 'conversations']) await db.run(`DELETE FROM ${table}`);
  conv = (await new ConversationsRepo(db).getOrCreate('zernio', 'understanding-test', 'Prueba')).id;
});

function interpretation(overrides: Record<string, unknown>) {
  return {
    object: {
      intent: 'answer',
      answeredField: 'none',
      clarification: null,
      pendingQuestion: null,
      action: {
        kind: 'none',
        targetId: null,
        query: null,
        evidence: '',
        confidence: 'high',
      },
      facts: [],
      ...overrides,
    },
    usage: { inputTokens: 1, outputTokens: 1 },
  };
}

describe('Interpretación — validación semántica de la evidencia', () => {
  it('descarta una objeción de precio que el mensaje no respalda', async () => {
    messageId = await new MessagesRepo(db).append(conv, 'user', 'Si');
    generateObjectMock.mockResolvedValue(
      interpretation({
        facts: [
          {
            field: 'priceConcern',
            value: 'explicit',
            messageId,
            evidence: 'Si',
            confidence: 'high',
          },
        ],
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.facts.priceConcern).toBeUndefined();
    expect(result.state.priceConcern).toBeUndefined();
    expect(result.state.juniorRequested).toBeUndefined();
  });

  it('acepta una objeción de precio respaldada por el mensaje', async () => {
    messageId = await new MessagesRepo(db).append(conv, 'user', 'Me parece caro');
    generateObjectMock.mockResolvedValue(
      interpretation({
        facts: [
          {
            field: 'priceConcern',
            value: 'explicit',
            messageId,
            evidence: 'Me parece caro',
            confidence: 'high',
          },
        ],
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.facts.priceConcern?.value).toBe('explicit');
    expect(result.state.priceConcern).toBe('explicit');
    expect(result.state.juniorRequested).toBe(true);
  });

  it('no convierte una pregunta concreta en la pregunta fija de aclaración', async () => {
    const text = '¿Qué me van a preguntar?';
    messageId = await new MessagesRepo(db).append(conv, 'user', text);
    generateObjectMock.mockResolvedValue(
      interpretation({
        intent: 'other',
        action: {
          kind: 'ask_doubt',
          targetId: null,
          query: null,
          evidence: text,
          confidence: 'high',
        },
      }),
    );

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.understanding?.action?.kind).toBe('none');
  });

  it('entiende «Siii» como confirmación del destinatario aunque el modelo no devuelva el hecho', async () => {
    const messages = new MessagesRepo(db);
    await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
    messageId = await messages.append(conv, 'user', 'Siii');
    generateObjectMock.mockResolvedValue(interpretation({ intent: 'other' }));

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.state.patientSubject).toBe('self');
    expect(result.understanding?.answeredField).toBe('recipient');
  });

  it('entiende la respuesta a la pregunta reformulada y respeta un «no»', async () => {
    const messages = new MessagesRepo(db);
    await messages.append(conv, 'assistant', 'Para confirmar: ¿la atención es para ti o para otra persona? 😊');
    messageId = await messages.append(conv, 'user', 'No, es para otra persona');
    generateObjectMock.mockResolvedValue(interpretation({ intent: 'other' }));

    const result = await understandConversation(env, db, conv, await advice(db, conv), {});
    expect(result.state.patientSubject).toBe('other');
  });
});
