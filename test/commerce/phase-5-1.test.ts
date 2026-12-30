import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo, type Offer } from '../../src/commerce/repo';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import {
  advice,
  bindPendingAnswer,
  firstAttentionStep,
  recipientQuestion,
  saveAdvice,
  subjectIn,
  visitQuestionFor,
} from '../../src/commerce/advice';
import { commercialToolReply, patientReference } from '../../src/commerce/replies';
import type { ConversationUnderstanding } from '../../src/commerce/understanding';
import type { Env } from '../../src/env';

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let env: Env;
let repo: CommerceRepo;
let conv: string;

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
  for (const table of [
    'payment_receipt_images',
    'payment_receipts',
    'commercial_coordination',
    'commercial_payments',
    'commercial_quotes',
    'commercial_offers',
    'communication_preferences',
    'notification_jobs',
    'notification_events',
    'tickets',
    'leads',
    'messages',
    'settings',
  ]) {
    await repo.db.run(`DELETE FROM ${table}`);
  }
  conv = (await new ConversationsRepo(repo.db).getOrCreate('zernio', crypto.randomUUID(), 'Prueba')).id;
  await repo.save(senior);
});

function requestPaymentUnderstanding(evidence: string, quoteId = 'q-1'): ConversationUnderstanding {
  return {
    messageId: 'm-1',
    intent: 'payment_request',
    answeredField: 'payment',
    pendingQuestion: null,
    clarification: null,
    action: { kind: 'request_payment', targetId: quoteId, query: null, evidence, confidence: 'high' },
    facts: {},
  };
}

describe('Fase 5.1 — sujeto del paciente', () => {
  it('reconoce al hijo cuando el problema se presenta con posesivo', () => {
    expect(subjectIn('mi hijo tiene problemas en el colegio y no sé a dónde llevarlo')).toBe('hijo');
    expect(subjectIn('mi hija necesita ayuda con su ansiedad')).toBe('hija');
    expect(subjectIn('a mi hijo le pasa algo en el colegio')).toBe('hijo');
  });

  it('tolera los typos más comunes del fallback determinista', () => {
    expect(subjectIn('mi ijo tiene problemas en el cole')).toBe('hijo');
    expect(subjectIn('mi hja necesita terapia')).toBe('hija');
  });

  it('no confunde el parentesco del contacto con el paciente', () => {
    expect(subjectIn('soy la mamá de un niño de 8 años, tiene problemas en el colegio')).toBe('other');
    expect(subjectIn('mi madre es psicóloga')).toBeUndefined();
    expect(subjectIn('mi pareja y yo queremos terapia de pareja')).toBeUndefined();
  });

  it('mantiene la detección explícita de «para mí» y «para mi hijo»', () => {
    expect(subjectIn('es para mí')).toBe('self');
    expect(subjectIn('es para mi hijo')).toBe('hijo');
  });

  it('el primer mensaje sobre el hijo avanza a la pregunta de visita, no a la de destinatario', async () => {
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'mi hijo tiene problemas en el colegio y no sé a dónde llevarlo', state);
    expect(step?.reason).toBe('visit_missing');
    expect(step?.question).toBe(visitQuestionFor({ patientSubject: 'hijo' }));
    expect(step?.question).not.toBe(recipientQuestion);
    expect((await advice(repo.db, conv)).patientSubject).toBe('hijo');
  });

  it('el mismo mensaje con typos también evita la pregunta de destinatario', async () => {
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'mi ijo tiene problemas en el cole', state);
    expect(step?.reason).toBe('visit_missing');
    expect((await advice(repo.db, conv)).patientSubject).toBe('hijo');
  });

  it('cuando el contacto se presenta como madre, el paciente no es la madre', async () => {
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'soy la mamá de un niño de 8 años, tiene problemas en el colegio', state);
    const saved = await advice(repo.db, conv);
    expect(saved.patientSubject).toBe('other');
    expect(saved.patientSubject).not.toBe('madre');
    expect(step?.reason).toBe('visit_missing');
    expect(step?.question).not.toBe(recipientQuestion);
  });

  it('sin sujeto explícito sí pregunta el destinatario una sola vez', async () => {
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'quiero una consulta', state);
    expect(step).toEqual({ question: recipientQuestion, reason: 'recipient_missing' });
  });

  it('une una respuesta con «mi hijo» a la pregunta de destinatario', async () => {
    await new MessagesRepo(repo.db).append(conv, 'assistant', '¿La atención sería para ti? 😊');
    const state = await bindPendingAnswer(repo.db, conv, 'mi hijo, lo vuelvo a repetir', {});
    expect(state.patientSubject).toBe('hijo');
  });

  it('el fallback de respuesta corta también tolera «mi ijo»', async () => {
    await new MessagesRepo(repo.db).append(conv, 'assistant', '¿La atención sería para ti? 😊');
    const state = await bindPendingAnswer(repo.db, conv, 'mi ijo, lo repito', {});
    expect(state.patientSubject).toBe('hijo');
  });
});

describe('Fase 5.1 — cotización dirigida al paciente', () => {
  const quote = { name: 'Consulta o sesión regular', priceMinor: 9000, advanceMinor: 5000, balanceMinor: 4000, modality: 'Presencial' };

  it('habla de la primera atención del hijo y de lo que le preocupa a él', () => {
    const reply = commercialToolReply('quoteService', quote, { firstAttention: true, visit: 'new', patientSubject: 'hijo' })!;
    expect(reply).toContain('la primera atención de tu hijo');
    expect(reply).toContain('lo que le preocupa a tu hijo');
    expect(reply).not.toContain('tu primera atención');
    expect(reply).not.toContain('lo que te preocupa');
  });

  it('mantiene la segunda persona cuando el paciente es el contacto', () => {
    const reply = commercialToolReply('quoteService', quote, { firstAttention: true, visit: 'new', patientSubject: 'self' })!;
    expect(reply).toContain('tu primera atención');
    expect(reply).toContain('lo que te preocupa');
  });

  it('usa una referencia neutra cuando el paciente es otra persona', () => {
    const reply = commercialToolReply('quoteService', quote, { firstAttention: true, visit: 'new', patientSubject: 'other' })!;
    expect(reply).toContain('la persona que recibirá la atención');
    expect(reply).not.toContain('tu primera atención');
  });

  it('describe la alternativa económica según el paciente y la distingue de la opción inicial', () => {
    const reply = commercialToolReply('quoteService', { ...quote, name: 'Consulta o sesión regular', priceMinor: 8000, advanceMinor: 800, balanceMinor: 7200 }, { lowerPriceAlternative: true, initialPriceMinor: 9000, patientSubject: 'hijo' })!;
    expect(reply).toContain('primera atención para tu hijo');
    expect(reply).toMatch(/menor precio/i);
    expect(reply).toContain('S/ 80.00');
    expect(reply).toContain('S/ 90.00');
    expect(reply).not.toMatch(/\b(?:junior|senior|m[aá]ster)\b/i);
  });

  it('patientReference conserva el vínculo declarado', () => {
    expect(patientReference('hija').person).toBe('tu hija');
    expect(patientReference(undefined).person).toBe('ti');
  });
});

describe('Fase 5.1 — repetición del precio ya presentado', () => {
  it('repite la cotización vigente aunque el intérprete la marque como pago', async () => {
    await saveAdvice(repo.db, conv, { patientSubject: 'hijo', visit: 'new' });
    const quoted = await repo.quote(conv, senior.id);
    if (!('quoteId' in quoted)) throw new Error(JSON.stringify(quoted));
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'si, cuanto cuesta', state, requestPaymentUnderstanding('si, cuanto cuesta', quoted.quoteId));
    expect(step).toEqual({ query: senior.name, reason: 'price_repeat' });
  });

  it('también repite la cotización cuando la intención es informativa', async () => {
    await saveAdvice(repo.db, conv, { patientSubject: 'hijo', visit: 'new' });
    const quoted = await repo.quote(conv, senior.id);
    if (!('quoteId' in quoted)) throw new Error(JSON.stringify(quoted));
    const state = await advice(repo.db, conv);
    const understanding: ConversationUnderstanding = {
      messageId: 'm-2', intent: 'information', answeredField: 'none', pendingQuestion: null, clarification: null,
      action: { kind: 'none', targetId: null, query: null, evidence: 'cuanto cuesta', confidence: 'high' }, facts: {},
    };
    const step = await firstAttentionStep(repo.db, conv, '¿cuánto cuesta?', state, understanding);
    expect(step).toEqual({ query: senior.name, reason: 'price_repeat' });
  });

  it('no repite el precio de un servicio distinto al que se está preguntando', async () => {
    await saveAdvice(repo.db, conv, { patientSubject: 'hijo', visit: 'new' });
    const quoted = await repo.quote(conv, senior.id);
    if (!('quoteId' in quoted)) throw new Error(JSON.stringify(quoted));
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, '¿cuánto cuesta la terapia de pareja?', state);
    expect(step).toBeNull();
  });
});
