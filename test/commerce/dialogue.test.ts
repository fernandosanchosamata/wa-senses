import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { CommerceRepo, type Offer } from '../../src/commerce/repo';
import { ConversationsRepo } from '../../src/db/conversations';
import {
  advice,
  explicitPriceConcern,
  firstAttentionStep,
  isConcreteQuestion,
  quoteAdvice,
  saveAdvice,
  validPriceConcernFact,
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

  it('no vuelve a cotizar si ya existe una propuesta presentada', async () => {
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
    expect(step).toBeNull();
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
