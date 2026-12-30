import { describe, expect, it } from 'vitest';
import { normalizeServiceTypos, priorServiceMention, subjectIn, visitAnswer } from '../../src/commerce/advice';
import { paymentPermission, planConversationTurn } from '../../src/commerce/conversation-policy';
import type { ConversationState } from '../../src/commerce/conversation-state';
import { commercialToolReply } from '../../src/commerce/replies';
import type { ConversationUnderstanding } from '../../src/commerce/understanding';
import { welcomeForGreeting } from '../../src/commerce/welcome';

const state: ConversationState = {
  version: 1, revision: 1, episodeId: 'episode', patient: { id: 'child', subject: 'hijo' },
  contact: {}, recommendation: { patientSubject: 'hijo' },
  owner: { kind: 'bot' }, blockedQuoteIds: [], lastUserMessageId: 'current',
  proposal: { id: 'quote', patientId: 'child', offerId: 'regular' },
  pending: { kind: 'acceptance', purpose: 'accept', messageId: 'question', patientId: 'child', quoteId: 'quote' },
};

const neutral: ConversationUnderstanding = {
  messageId: 'current', intent: 'answer', answeredField: 'none',
  clarification: null, pendingQuestion: null, facts: {},
};

describe('Regresiones anonimizadas de la fase 5.2.A', () => {
  it('conserva bienvenida y emojis para un lote de saludos, no para una solicitud', () => {
    expect(welcomeForGreeting('hola\nbuen dias')).toContain('👋✨');
    expect(welcomeForGreeting('hola\nbuenos tardes')).toContain('👋✨');
    expect(welcomeForGreeting('hola\nbuenos días\nquisiera una cita')).toBeNull();
    expect(welcomeForGreeting('hola buenas tades')).toContain('👋✨');
    expect(welcomeForGreeting('buenas tarades')).toContain('👋✨');
    expect(welcomeForGreeting('buenas tardez senses')).toContain('👋✨');
    expect(welcomeForGreeting('buenas tades necesito una cita')).toBeNull();
  });

  it('identifica al hijo y reconoce respuestas contextuales de visita', () => {
    expect(subjectIn('Hola, mi hijo se porta mal y no sé qué hacer')).toBe('hijo');
    expect(subjectIn('Mi hijo es psicólogo')).toBeUndefined();
    expect(visitAnswer('Ya recibió una hace un mes, pero queremos retomar.')).toBe('returning');
    expect(visitAnswer('Ya te dije que sí recibió el mes pasado y queremos retomar')).toBe('returning');
    expect(visitAnswer('Ya recibió una hace un mes en otro centro')).toBeUndefined();
    expect(visitAnswer('Priemra')).toBe('new');
  });

  it('responde horarios y agradecimientos sin reabrir la venta', () => {
    expect(planConversationTurn(state, 'Y cuáles son sus horarios disponibles', { ...neutral, intent: 'care_request' }).kind).toBe('inform');
    expect(planConversationTurn(state, 'Entiendo', neutral)).toMatchObject({ kind: 'reply', reason: 'acknowledgement' });
    expect(commercialToolReply('acceptQuote', { error: 'explicit_acceptance_required' })).not.toContain('responder');
  });

  it('acepta una confirmación explícita vinculada al turno y propuesta, no un sí genérico', () => {
    expect(paymentPermission(state, 'Sí estoy de acuerdo', neutral, 'current', 'quote').allowed).toBe(true);
    expect(paymentPermission(state, 'Sí estoy de acuerdo', neutral, 'older', 'quote').allowed).toBe(false);
    expect(paymentPermission(state, 'Sí estoy de acuerdo', neutral, 'current', 'other-quote').allowed).toBe(false);
    expect(paymentPermission(state, 'Sí', neutral, 'current', 'quote').allowed).toBe(false);
  });
});

describe('H4/H5 — retorno con servicio previo', () => {
  it('normaliza erratas frecuentes solo para clasificar', () => {
    expect(normalizeServiceTypos('solo tomo 1 session de evaluacoion')).toContain('sesion de evaluacion');
    expect(normalizeServiceTypos('otra session')).toContain('sesion');
    expect(normalizeServiceTypos('Evaluación')).toContain('evaluacion');
  });
  it('reconoce el servicio previo mencionado con errata', () => {
    expect(priorServiceMention('ya recibio el mes pasado, solo tomo 1 session de evaluacoion')).toBe('la evaluación');
    expect(priorServiceMention('queremos retomar la terapia de pareja')).toBe('la terapia de pareja');
    expect(priorServiceMention('mi hijo tiene problemas en el colegio')).toBeUndefined();
  });
  it('la cotización de retorno explica la finalidad antes de los importes', () => {
    const reply = commercialToolReply('quoteService', {
      name: 'Consulta o sesión regular', modality: 'Presencial',
      priceMinor: 9000, advanceMinor: 5000, balanceMinor: 4000,
    }, { firstAttention: true, visit: 'returning', patientSubject: 'hijo' })!;
    expect(reply).toContain('espacio para conversar con un psicólogo');
    expect(reply.indexOf('espacio para conversar')).toBeLessThan(reply.indexOf('S/ 90.00'));
    expect(reply).toContain('S/ 50.00');
    expect(reply).not.toMatch(/Senior|especialización media/i);
  });
});
