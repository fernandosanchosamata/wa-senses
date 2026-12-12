import { describe, expect, it } from 'vitest';
import { subjectIn, visitAnswer } from '../../src/commerce/advice';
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
