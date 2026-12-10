import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo, type Offer } from '../../src/commerce/repo';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import {
  advice,
  bindPendingAnswer,
  explicitPriceConcern,
  firstAttentionStep,
  isConcreteQuestion,
  quoteAdvice,
  recipientClarification,
  recipientQuestion,
  recipientStep,
  saveAdvice,
  validPriceConcernFact,
  visitQuestionFor,
} from '../../src/commerce/advice';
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
  conv = (await new ConversationsRepo(repo.db).getOrCreate('zernio', '51900000001', 'Prueba')).id;
  await repo.save(senior);
});

function priceConcernUnderstanding(
  evidence: string,
  value: 'explicit' | 'undecided' = 'explicit',
): ConversationUnderstanding {
  return {
    messageId: 'm-1',
    intent: 'answer',
    answeredField: 'none',
    pendingQuestion: null,
    clarification: null,
    action: { kind: 'none', targetId: null, query: null, evidence, confidence: 'high' },
    facts: {
      priceConcern: {
        field: 'priceConcern',
        value,
        messageId: 'm-1',
        evidence,
        confidence: 'high',
      },
    },
  } as ConversationUnderstanding;
}

function informationUnderstanding(text: string): ConversationUnderstanding {
  return {
    messageId: 'm-price',
    intent: 'information',
    answeredField: 'none',
    pendingQuestion: null,
    clarification: null,
    action: { kind: 'none', targetId: null, query: null, evidence: text, confidence: 'high' },
    facts: {},
  } as ConversationUnderstanding;
}

describe('Respuestas cortas cuando el intérprete no está disponible', () => {
  it('une un «si» a la pregunta de destinatario y evita repetirla', async () => {
    const messages = new MessagesRepo(repo.db);
    await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
    await messages.append(conv, 'user', 'si');
    const state = await bindPendingAnswer(repo.db, conv, 'si', {
      pendingQuery: 'consulta sesion regular senior',
    });
    expect(state.patientSubject).toBe('self');
  });

  it('une un «no» a la pregunta de destinatario sin asumir que es para la persona que escribe', async () => {
    const messages = new MessagesRepo(repo.db);
    await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
    await messages.append(conv, 'user', 'no');
    const state = await bindPendingAnswer(repo.db, conv, 'no', {});
    expect(state.patientSubject).toBe('other');
  });

  it('une «es la primera vez» a la pregunta de antecedentes', async () => {
    const messages = new MessagesRepo(repo.db);
    await messages.append(conv, 'assistant', '¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊');
    await messages.append(conv, 'user', 'es la primera vez');
    const state = await bindPendingAnswer(repo.db, conv, 'es la primera vez', {
      patientSubject: 'self',
      pendingQuery: 'consulta sesion regular senior',
    });
    expect(state.visit).toBe('new');
  });

  it('reconoce variantes y errores de escritura de la respuesta al destinatario', async () => {
    for (const [answer, expected] of [
      ['sii', 'self'],
      ['siiii', 'self'],
      ['sip', 'self'],
      ['claro', 'self'],
      ['obvio', 'self'],
      ['ok', 'self'],
      ['aja', 'self'],
      ['si, para mi', 'self'],
      ['mi hijo', 'hijo'],
      ['nooo', 'other'],
      ['nop', 'other'],
      ['para otra persona', 'other'],
    ] as const) {
      const messages = new MessagesRepo(repo.db);
      await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
      const state = await bindPendingAnswer(repo.db, conv, answer, {});
      expect(state.patientSubject, answer).toBe(expected);
    }
  });

  it('reconoce variantes de primera vez y de atención previa', async () => {
    for (const [answer, expected] of [
      ['primera vez', 'new'],
      ['es mi primera vez', 'new'],
      ['nooo', 'new'],
      ['nunca', 'new'],
      ['sii', 'returning'],
      ['sip', 'returning'],
      ['claro', 'returning'],
      ['ya me atendí', 'returning'],
      ['ya fui', 'returning'],
    ] as const) {
      const messages = new MessagesRepo(repo.db);
      await messages.append(conv, 'assistant', '¿Ya has recibido atención en SENSES o sería tu primera consulta? 😊');
      const state = await bindPendingAnswer(repo.db, conv, answer, { patientSubject: 'self' });
      expect(state.visit, answer).toBe(expected);
    }
  });

  it('no interpreta un «si» que no responde a una pregunta del bot', async () => {
    const messages = new MessagesRepo(repo.db);
    await messages.append(conv, 'assistant', 'La consulta regular cuesta S/ 90.00.');
    await messages.append(conv, 'user', 'si');
    const state = await bindPendingAnswer(repo.db, conv, 'si', {});
    expect(state.patientSubject).toBeUndefined();
    expect(state.visit).toBeUndefined();
  });
});

describe('Pregunta de destinatario sin bucle', () => {
  it('pregunta una vez, reformula como elección y luego continúa con un supuesto explícito', async () => {
    const messages = new MessagesRepo(repo.db);
    await saveAdvice(repo.db, conv, {});
    const state = await advice(repo.db, conv);

    const first = await recipientStep(repo.db, conv, state);
    expect(first).toEqual({ question: recipientQuestion, reason: 'recipient_missing' });

    await messages.append(conv, 'assistant', first.question!);
    await messages.append(conv, 'user', 'mmm no sé');
    const second = await recipientStep(repo.db, conv, state);
    expect(second).toEqual({ question: recipientClarification, reason: 'recipient_clarification' });

    await messages.append(conv, 'assistant', second.question!);
    await messages.append(conv, 'user', 'bueno');
    const third = await recipientStep(repo.db, conv, state);
    expect(third).toEqual({ reason: 'recipient_assumed' });
    expect((await advice(repo.db, conv)).patientSubject).toBe('self');
  });

  it('primera atención no repite la pregunta de destinatario ya formulada', async () => {
    const messages = new MessagesRepo(repo.db);
    await saveAdvice(repo.db, conv, {});
    await messages.append(conv, 'assistant', '¿La atención sería para ti? 😊');
    await messages.append(conv, 'user', 'quisiera una consulta');
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(repo.db, conv, 'quisiera una consulta', state);
    expect(step?.reason).toBe('recipient_clarification');
    expect(step?.question).not.toBe(recipientQuestion);
  });

  it('un destinatario no reconocido nunca vuelve a la pregunta inicial', () => {
    expect(visitQuestionFor({ patientSubject: 'esposo' })).not.toBe(recipientQuestion);
  });
});

describe('Precio solicitado directamente', () => {
  it('cotiza la consulta regular sin pedir permiso ni agregar preguntas innecesarias', async () => {
    await saveAdvice(repo.db, conv, { visit: 'new', patientSubject: 'self' });
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(
      repo.db,
      conv,
      '¿Cuánto cuesta?',
      state,
      informationUnderstanding('¿Cuánto cuesta?'),
    );
    expect(step).toMatchObject({ reason: 'price_requested', query: 'consulta sesion regular senior' });
  });

  it('no impone la consulta regular cuando se pregunta por un servicio específico', async () => {
    await saveAdvice(repo.db, conv, { visit: 'new', patientSubject: 'self' });
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(
      repo.db,
      conv,
      '¿Cuánto cuesta la terapia de pareja?',
      state,
      informationUnderstanding('¿Cuánto cuesta la terapia de pareja?'),
    );
    expect(step).toBeNull();
  });

  it('repite la propuesta presentada en lugar de crear otra', async () => {
    await saveAdvice(repo.db, conv, { visit: 'new', patientSubject: 'self' });
    const offer = (await repo.get('consulta-senior'))!;
    await repo.quote(conv, offer.id);
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(
      repo.db,
      conv,
      '¿Cuánto cuesta?',
      state,
      informationUnderstanding('¿Cuánto cuesta?'),
    );
    expect(step).toMatchObject({ reason: 'price_repeat', query: offer.name });
    expect(await repo.db.first('SELECT COUNT(*) n FROM commercial_quotes WHERE conversation_id=?', [conv])).toEqual({ n: 1 });
  });
});

describe('Reglas de diálogo — pregunta concreta vs. duda genérica', () => {
  it('reconoce preguntas concretas con y sin signos de interrogación', () => {
    for (const text of [
      '¿A por qué esa sesión?',
      'a porque esa sesion?',
      'que me van a preguntar',
      '¿Qué me van a preguntar en la sesión?',
      '¿Cuánto cuesta?',
      'Hay algo mas economico',
      '¿Puedo ir acompañado?',
    ]) {
      expect(isConcreteQuestion(text), text).toBe(true);
    }
  });

  it('no confunde una duda genérica, una respuesta breve ni una objeción negada', () => {
    for (const text of [
      '',
      'si',
      'no',
      'Tengo una duda',
      'no me parece caro',
      'lo pensaré',
      'menor precio',
      'esta bien ese',
      'es la primera vez',
    ]) {
      expect(isConcreteQuestion(text), text).toBe(false);
    }
  });
});

describe('Regla económica — solo una objeción o solicitud explícita habilita la alternativa', () => {
  it('acepta las expresiones económicas explícitas y las variantes', () => {
    for (const text of [
      'me parece caro',
      'está muy caro',
      'no me alcanza',
      'no puedo pagar',
      'más barato por favor',
      'menor precio',
      '¿Hay algo más económico?',
      'busco una opción económica',
      'precio más bajo',
      'fuera de mi presupuesto',
    ]) {
      expect(explicitPriceConcern(text), text).toBe(true);
    }
  });

  it('no interpreta negación, indecisión, silencio ni preguntas informativas como objeción', () => {
    for (const text of [
      'no me parece caro',
      'no es caro',
      'no me parece nada caro',
      'para nada caro',
      'lo pensaré',
      'necesito pensarlo',
      'si',
      '',
      '   ',
      '¿Qué incluye la sesión?',
      '¿A por qué esa sesión?',
    ]) {
      expect(explicitPriceConcern(text), text).toBe(false);
    }
  });

  it('invalida un hecho de precio que las palabras del cliente no respaldan', () => {
    expect(validPriceConcernFact('explicit', 'Si')).toBe(false);
    expect(validPriceConcernFact('explicit', 'no me parece caro')).toBe(false);
    expect(validPriceConcernFact('explicit', 'me parece caro')).toBe(true);
    expect(validPriceConcernFact('undecided', 'lo pensaré')).toBe(true);
    expect(validPriceConcernFact('undecided', 'Si')).toBe(false);
  });

  it('no activa la alternativa por un «si» mal etiquetado por el intérprete', async () => {
    await saveAdvice(repo.db, conv, { visit: 'new', patientSubject: 'self' });
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(
      repo.db,
      conv,
      'Si',
      state,
      priceConcernUnderstanding('Si'),
    );
    expect(step?.reason).not.toBe('lower_price_requested');
    expect(step?.query).toBeUndefined();
  });

  it('sí activa la alternativa cuando el cliente pide menor precio', async () => {
    await saveAdvice(repo.db, conv, { visit: 'new', patientSubject: 'self' });
    const state = await advice(repo.db, conv);
    const step = await firstAttentionStep(
      repo.db,
      conv,
      'menor precio',
      state,
      priceConcernUnderstanding('menor precio'),
    );
    expect(step).toMatchObject({ reason: 'lower_price_requested' });
  });

  it('el bloqueo de primera consulta no invita a pedir una tarifa menor', async () => {
    await saveAdvice(repo.db, conv, {
      visit: 'new',
      patientSubject: 'self',
      juniorRequested: true,
    });
    const offer = (await repo.get('consulta-senior'))!;
    const block = await quoteAdvice(repo, conv, offer);
    expect(block?.error).toBe('first_consultation_required');
    expect(block?.message).not.toMatch(/menor precio|menor costo|más económico|mas economico|alternativa de menor/i);
    expect(block?.message).toContain('Consulta o sesión regular');
  });
});
