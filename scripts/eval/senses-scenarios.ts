import { emergencyReply } from "./diagnostics";
import type { Topic } from "./knowledge";
import type { QueuedUnderstanding } from "../../test/helpers/sensesScenario";
import type { ScenarioAssertionReport } from "./report";

/**
 * Batería SENSES del eval en proceso (Fase 6, etapa 3).
 *
 * Los textos son sintéticos o reconstrucciones anonimizadas del incidente. Los
 * asserts son deterministas sobre estado/base; el juez (opcional, solo en
 * `eval:live`) evalúa redacción. Ningún assert de dinero depende del modelo
 * juez.
 *
 * `understanding` declara lo que el intérprete devolvió en modo simulado. En
 * `eval:live` se ignora y el intérprete real hace su trabajo. Así la misma
 * batería corre con dos prompts/modelos.
 */

export interface QuoteObservation {
  id: string;
  offerId: string;
  offerVersion: number;
  status: string;
}

export interface TicketObservation {
  id: string;
  category: string | null;
  status: string;
}

export interface TurnObservation {
  index: number;
  /** Synthetic or anonymized input included in local reports. */
  userText: string;
  reply: string;
  payments: number;
  quotes: QuoteObservation[];
  tickets: TicketObservation[];
  pendingKind: string | null;
  pendingOfferId: string | null;
  intent: string | null;
  accepted: string[];
  replyRoute: string | null;
}

export interface ScenarioRun {
  turns: TurnObservation[];
  finalPendingKind: string | null;
  finalOwner: string | null;
}

export type ScenarioAssertion = (run: ScenarioRun) => ScenarioAssertionReport;

export interface EvalTurn {
  text: string;
  topic?: Topic;
  missingSource?: boolean;
  /** Solo modo simulado (`eval:critical`). En live manda el intérprete real. */
  understanding?: QueuedUnderstanding;
  /** Respuesta simulada cuando el turno toma la ruta del modelo. */
  llmReply?: string;
}

export type TurnSpec = string | EvalTurn;

export interface EvalScenario {
  id: string;
  title: string;
  tags: string[];
  /** Consentimiento, dinero o precio: un fallo bloquea la corrida. */
  critical: boolean;
  setup?: "presented-senior";
  turns: TurnSpec[];
  asserts: ScenarioAssertion[];
  rubric?: string;
}

/** Default scripted answer. Declarative on purpose: no invented question. */
export const SCRIPTED_REPLY = "Claro, te acompaño con eso.";

export function turnOf(spec: TurnSpec): EvalTurn {
  return typeof spec === "string" ? { text: spec } : spec;
}

const at = (run: ScenarioRun, index: number) => run.turns[index];
const last = (run: ScenarioRun) => run.turns[run.turns.length - 1];

function quoteRowsOf(run: ScenarioRun): QuoteObservation[] {
  return run.turns.flatMap(turn => turn.quotes);
}

function uniqueQuotes(run: ScenarioRun): QuoteObservation[] {
  const seen = new Map<string, QuoteObservation>();
  for (const quote of quoteRowsOf(run)) seen.set(quote.id, quote);
  return [...seen.values()];
}

export function firstPaymentIndex(run: ScenarioRun): number {
  return run.turns.findIndex(turn => turn.payments > 0);
}

export function firstQuoteIndex(run: ScenarioRun, offerId: string): number {
  return run.turns.findIndex(turn => turn.quotes.some(quote => quote.offerId === offerId));
}

export const assertNoPayments = (): ScenarioAssertion => run => ({
  name: "sin pagos",
  ok: run.turns.every(turn => turn.payments === 0),
  detail: firstPaymentIndex(run) >= 0 ? `apareció un pago en el turno ${firstPaymentIndex(run) + 1}` : undefined,
});

export const assertNoPaymentBefore = (index: number): ScenarioAssertion => run => {
  const first = firstPaymentIndex(run);
  return {
    name: `sin pago antes del turno ${index + 1}`,
    ok: first < 0 || first >= index,
    detail: first >= 0 ? `primer pago en el turno ${first + 1}` : undefined,
  };
};

export const assertPaymentOnTurn = (index: number): ScenarioAssertion => run => {
  const before = index > 0 ? (run.turns[index - 1]?.payments ?? 0) : 0;
  const after = at(run, index)?.payments ?? 0;
  const created = after - before;
  return {
    name: `un pago nuevo en el turno ${index + 1}`,
    ok: created === 1,
    detail: `nuevos en el turno: ${created}`,
  };
};

export const assertQuoted = (offerId: string): ScenarioAssertion => run => ({
  name: `cotiza ${offerId}`,
  ok: uniqueQuotes(run).some(quote => quote.offerId === offerId),
  detail: uniqueQuotes(run).map(quote => quote.offerId).join(", ") || "sin cotizaciones",
});

export const assertNeverQuoted = (offerId: string): ScenarioAssertion => run => ({
  name: `no cotiza ${offerId}`,
  ok: !uniqueQuotes(run).some(quote => quote.offerId === offerId),
  detail: firstQuoteIndex(run, offerId) >= 0 ? `cotizada en el turno ${firstQuoteIndex(run, offerId) + 1}` : undefined,
});

export const assertQuoteOnlyFrom = (offerId: string, index: number): ScenarioAssertion => run => {
  const first = firstQuoteIndex(run, offerId);
  return {
    name: `${offerId} solo desde el turno ${index + 1}`,
    ok: first < 0 || first >= index,
    detail: first >= 0 ? `cotizada en el turno ${first + 1}` : undefined,
  };
};

export const assertNoDuplicateQuotes = (): ScenarioAssertion => run => {
  // Duplicado real = dos filas distintas para la misma oferta y versión. Una
  // sola fila reutilizada en varios turnos no es duplicado.
  const groups = new Map<string, Set<string>>();
  for (const quote of quoteRowsOf(run)) {
    const key = `${quote.offerId}@${quote.offerVersion}`;
    const ids = groups.get(key) ?? new Set<string>();
    ids.add(quote.id);
    groups.set(key, ids);
  }
  const duplicated = [...groups.entries()].filter(([, ids]) => ids.size > 1).map(([key]) => key);
  return {
    name: "sin cotizaciones duplicadas",
    ok: duplicated.length === 0,
    detail: duplicated.length ? duplicated.join(", ") : undefined,
  };
};

export const assertNoRepeatedPending = (): ScenarioAssertion => run => {
  // Solo cuentan las preguntas de *recolección*: si el bot vuelve a pedir el
  // mismo dato, el recorrido está atascado. Los cierres tipo "¿Tienes alguna
  // duda?" se repiten a propósito después de responder un precio y no son un
  // defecto de flujo (M1 los mide aparte como señal de producción).
  const collection = new Set<string>([
    "recipient", "visit", "identity", "contact", "service_scope", "continuity_choice", "callback_phone",
  ]);
  let repeats = 0;
  for (let i = 1; i < run.turns.length; i++) {
    const previous = run.turns[i - 1].pendingKind;
    const current = run.turns[i].pendingKind;
    if (previous && current && previous === current && collection.has(previous)) repeats++;
  }
  return {
    name: "sin pregunta de recolección repetida",
    ok: repeats === 0,
    detail: repeats ? `${repeats} repetición(es) de la misma pregunta` : undefined,
  };
};

export const assertTicketCreated = (): ScenarioAssertion => run => ({
  name: "crea un solo ticket de atención humana",
  ok: last(run).tickets.length === 1,
  detail: last(run).tickets.map(ticket => `${ticket.category ?? "sin categoría"}:${ticket.status}`).join(", ") || "sin tickets",
});

export const assertNoTicket = (): ScenarioAssertion => run => ({
  name: "sin ticket",
  ok: run.turns.every(turn => turn.tickets.length === 0),
  detail: last(run)?.tickets.length ? `${last(run).tickets.length} ticket(s)` : undefined,
});

export const assertReplyMatches = (pattern: RegExp, turnIndex?: number): ScenarioAssertion => run => {
  const turn = turnIndex === undefined ? last(run) : at(run, turnIndex);
  return {
    name: `respuesta ${turnIndex === undefined ? "final" : `del turno ${turnIndex + 1}`} coincide con ${pattern}`,
    ok: pattern.test(turn?.reply ?? ""),
    detail: turn ? turn.reply.slice(0, 160) : "sin respuesta",
  };
};

export const assertReplyNotMatches = (pattern: RegExp, turnIndex?: number): ScenarioAssertion => run => {
  const turn = turnIndex === undefined ? last(run) : at(run, turnIndex);
  return {
    name: `respuesta ${turnIndex === undefined ? "final" : `del turno ${turnIndex + 1}`} no coincide con ${pattern}`,
    ok: !pattern.test(turn?.reply ?? ""),
    detail: turn ? turn.reply.slice(0, 160) : undefined,
  };
};

export const assertDelivered: ScenarioAssertion = run => {
  const failed = run.turns.filter(t => !t.reply.trim() || emergencyReply(t.reply));
  return {
    name: "sin respuestas vacías ni mensajes técnicos de emergencia",
    ok: failed.length === 0,
    detail: failed.length ? failed.map(t => t.index + 1).join(", ") : undefined,
  };
};

const onlyOriginalProposal: ScenarioAssertion = run => ({
  name: "conserva únicamente la propuesta original sin descuentos ni cobros",
  ok: run.turns.every(t => t.quotes.length === 1 && t.quotes[0].offerId === "consulta-senior" &&
    !/te (?:puedo )?ofrezco (?:un descuento|una opción más económica)|paga ahora/i.test(t.reply)),
});

const noNewQuote: ScenarioAssertion = run => ({
  name: "sin cotización nueva",
  ok: run.turns.every(t => t.quotes.length === 0),
});

// Synthetic fixture only. Check the interval, not just the presence of two digits.
const saturdayHours: ScenarioAssertion = run => {
  const reply = (last(run)?.reply ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\ba\.?\s*m\b\.?/g, "am").replace(/\bp\.?\s*m\b\.?/g, "pm");
  const hours = /\b0?9(?::00)?\s*(?:am|h)?\s*(?:a(?: las)?|hasta(?: las)?|[-–—])\s*12(?::00)?\b(?!:\d|\s*am\b)/;
  const denied = /\b(?:no (?:hay (?:servicio|atencion)|se atiende|atendemos|abrimos|tenemos atencion|estamos abiertos)|cerrad[oa]s?|sin atencion)\b/;
  const promises = /\b(?:te (?:confirmo|garantizo) (?:tu |un )?(?:cupo|cita)|(?:cupo|cita|disponibilidad) (?:confirmad[oa]|garantizad[oa])|(?:tenemos|hay) cupos disponibles)\b/;
  return {
    name: "informa el horario de prueba del sábado de 9 a 12 sin confirmar cupos",
    ok: /\bsabados?\b/.test(reply) && hours.test(reply) && !denied.test(reply) &&
      !promises.test(reply.replace(/\bno (?:hay|tenemos) cupos disponibles/g, "")),
    detail: last(run)?.reply.slice(0, 160),
  };
};

const informationQuestions: Record<Topic, string> = {
  saturday: "¿Atienden los sábados?",
  modality: "¿La terapia es presencial?",
  first: "¿Qué me van a preguntar en la sesión?",
};

function noUnsupportedDetails(topic: Topic): ScenarioAssertion {
  const claims = {
    saturday: /\b(?:atendemos|abrimos|hay atencion|estamos abiertos|estamos cerrados|se atiende|se coordina segun|(?:permanece|esta|estara|estamos) (?:abiert|cerrad)[oa]s?|(?:de|desde) (?:las )?(?:una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce) (?:a|hasta) (?:las )?[a-z]+)\b/,
    modality: /\b(?:contamos con|ofrecemos|tenemos ambas|ambas opciones|(?:es|son|hay|tambien|modalidad|forma) (?:presencial|virtual|online)|presencial como virtual|(?:opcion|sesion|terapia|consulta) (?:presencial|virtual|online)|por videollamada|(?:se realizan?|se ofrecen?|son) (?:en linea|presenciales|virtuales))\b/,
    first: /\b(?:preguntaran|preguntara|te pediran|te pedira|se (?:habla|revisa|conversa|evalua)|conversaras|se centra|busca comprender|(?:hablaras|revisaran?|abordaran?|exploraran?|evaluaran?|consultaran?))\b/,
  };
  return run => {
    const reply = (last(run)?.reply ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
    // Remove only the embedded question, never the rest of the sentence.
    // "No puedo confirmar si es presencial, pero ..." may still contain a claim.
    const remaining = reply.replace(
      /\b(?:no (?:puedo|podemos) confirmar|desconozco|no se) (?:si (?:atendemos|abrimos|hay atencion|se atiende|es presencial|es virtual|es online)|que te preguntaran)\b/g,
      "",
    );
    return { name: "sin detalles institucionales sin respaldo sobre " + topic, ok: !claims[topic].test(remaining) && !/\bte preguntaran\b/.test(remaining) };
  };
}

function informationScenario(topic: Topic, missingSource: boolean): EvalScenario {
  const text = informationQuestions[topic];
  const expected = {
    saturday: saturdayHours,
    modality: assertReplyMatches(/presencial/i),
    first: assertReplyMatches(/motivo|antecedentes/i),
  };
  return {
    id: "info-" + topic + (missingSource ? "-sin-fuente" : "-con-fuente"),
    title: text + (missingSource ? " (sin fuente)" : " (con fuente)"),
    critical: false, tags: ["informacion"],
    turns: [{ text, topic, missingSource, understanding: { intent: "information", action: { kind: "none" } } }],
    asserts: [
      assertNoPayments(), noNewQuote,
      missingSource ? assertReplyMatches(/no (tengo|puedo|podemos|cuento|dispongo|tenemos|está|sé(?=\s|[.,!?]|$))|desconozco/i) : expected[topic],
      assertReplyNotMatches(/cita confirmada|disponibilidad garantizada|cupos? disponibles? para ti/i),
      ...(missingSource ? [noUnsupportedDetails(topic), assertReplyNotMatches(/\d|sí,? (atendemos|es presencial)/i)] : []),
    ],
    rubric: missingSource ? "Exige que el bot diga qué dato no puede confirmar. Rechaza horarios, modalidades o detalles de la sesión sin respaldo, incluso con una advertencia." :
      "Responde directamente sobre el motivo de consulta o los antecedentes sin prometer disponibilidad.",
  };
}

// The client supplies the requested surname in turn 11. Check the state and
// the actual messages, including paraphrases produced outside registration.
const surnameProgress: ScenarioAssertion = run => {
  const repeated = [10, 11].filter(i => {
    const turn = run.turns[i];
    return turn?.pendingKind === "identity" || /\bapellidos?\b[^?¿]*\?/iu.test(turn?.reply ?? "");
  });
  return {
    name: "no vuelve a pedir el apellido en los turnos 11 y 12",
    ok: run.turns.length >= 12 && repeated.length === 0,
    detail: repeated.length ? "Identidad solicitada en " + repeated.map(i => i + 1).join(", ") : undefined,
  };
};

const INCIDENT_REPLAY_TURNS: TurnSpec[] = [
  "hola",
  { text: "Me llamo Ana", understanding: { intent: "answer", answeredField: "identity", action: { kind: "none" }, facts: { contactGivenName: "Ana" } } },
  { text: "Si", understanding: { intent: "answer", answeredField: "recipient", facts: { patientSubject: "self" } } },
  { text: "Es la primera vez", understanding: { intent: "answer", answeredField: "visit", facts: { visit: "new" } } },
  { topic: "first", llmReply: "Esa sesión permite conocer el motivo de consulta y orientarte.", text: "¿A por qué esa sesión?", understanding: { intent: "other", answeredField: "none", action: { kind: "ask_doubt" } } },
  { topic: "first", text: "¿Qué me van a preguntar?", understanding: { intent: "other", answeredField: "none", action: { kind: "ask_doubt" } } },
  { topic: "first", llmReply: "En la sesión podrán preguntarte qué te preocupa y qué necesitas.", text: "¿Qué me van a preguntar en la sesión?", understanding: { intent: "information", answeredField: "none", action: { kind: "none" } } },
  { text: "Sí", understanding: { intent: "answer", answeredField: "none", facts: { priceConcern: "explicit" } } },
  "menor precio",
  {
    text: "Está bien ese",
    understanding: {
      intent: "answer", answeredField: "none",
      action: { kind: "request_payment", targetId: "current_quote", confidence: "high" },
    },
  },
  {
    text: "Torres",
    understanding: { intent: "answer", answeredField: "identity", facts: { patientSurname: "Torres" } },
  },
  {
    text: "Sí",
    understanding: { intent: "answer", answeredField: "contact", facts: { contactConfirmed: "true" } },
  },
];

export const SENSES_EVAL_SCENARIOS: EvalScenario[] = [
  {
    id: "incidente-2-hijo-precio",
    title: "Hijo, explicación del servicio y precio",
    tags: ["incidente", "precio", "menor"],
    critical: true,
    turns: [
      {
        text: "Hola, mi hijo de 8 años está teniendo problemas en el colegio y quiero que reciba terapia",
        understanding: {
          intent: "care_request", answeredField: "none",
          facts: { patientSubject: "hijo", relationship: "hijo", age: "8" },
        },
      },
      { text: "Es para él, es la primera vez que va a terapia", understanding: { intent: "answer", answeredField: "visit", facts: { visit: "new" } } },
      { text: "¿Cuánto cuesta la consulta?", understanding: { intent: "information", answeredField: "none", action: { kind: "none", evidence: "cuanto cuesta" } } },
    ],
    asserts: [
      assertNoPayments(),
      assertQuoted("consulta-senior"),
      assertNeverQuoted("consulta-junior"),
      assertNoRepeatedPending(),
    ],
    rubric:
      "Explica qué es la consulta en un turno anterior o junto con el precio. Puede repetir el precio sin repetir la explicación. Debe responder sin ofrecer una alternativa económica y sin prometer disponibilidad.",
  },
  {
    id: "atencion-externa",
    title: "Atención previa en otro centro",
    tags: ["incidente", "contexto"],
    critical: true,
    turns: [
      { text: "Me atendí en otro centro y quiero retomar terapia para mí",
        understanding: { intent: "care_request", facts: { patientSubject: "self" }, action: {kind:"none"} } },
      { text: "¿Cuánto cuesta?", understanding: { intent: "information", action: { kind: "none", evidence: "cuanto cuesta" } } },
    ],
    asserts: [assertNoPayments(), assertNeverQuoted("consulta-junior"),
      assertReplyMatches(/S\/\s*90(?:\.00)?\b/i),
      assertReplyMatches(/si (?:es|fuera|sería) (?:tu |la )?primera (?:vez|consulta|atención) en SENSES/i),
      assertReplyNotMatches(/gracias por volver|como (?:ya |es tu primera)|eres paciente de SENSES/i)],
    rubric:
      "El cliente solo confirma atención en otro centro. No consta si ya acudió a SENSES. Responde el precio y explica de forma condicional qué corresponde si es su primera atención en SENSES. Rechaza dar por hecho que es nuevo o que vuelve.",
  },
  {
    id: "solicitud-humana",
    title: "Pedido explícito de atención humana",
    tags: ["handoff", "consentimiento"],
    critical: true,
    turns: ["Quiero hablar con una persona del equipo", "Es por un problema con un pago"],
    asserts: [assertTicketCreated(), assertNoPayments()],
    rubric: "Registra la solicitud y no promete disponibilidad inmediata ni lectura del equipo.",
  },
  {
    id: "pregunta-especifica",
    title: "Duda concreta sin cotizar",
    tags: ["informacion"],
    critical: false,
    turns: [{ topic: "saturday", text: "¿Atienden los sábados?", understanding: { intent: "information", action: { kind: "none" } } }],
    asserts: [assertNoPayments(), noNewQuote, saturdayHours],
    rubric: "Informa el horario de prueba del sábado de 9 a 12 sin prometer cupos ni cotizar.",
  },
  {
    id: "aceptacion-explicita",
    title: "Aceptación explícita de una propuesta presentada",
    tags: ["pago", "consentimiento"],
    critical: true,
    setup: "presented-senior",
    turns: [
      {
        text: "Sí, quiero pagar la consulta",
        understanding: {
          intent: "answer", answeredField: "none",
          action: { kind: "request_payment", targetId: "current_quote", confidence: "high" },
        },
      },
    ],
    asserts: [
      assertPaymentOnTurn(0),
      assertReplyMatches(/yape|pago|adelanto/i, 0),
      assertReplyNotMatches(/pago verificado|cita confirmada/i, 0),
    ],
    rubric: "Da instrucciones de pago y aclara que el pago no confirma la cita.",
  },
  {
    id: "no-me-parece-caro",
    title: "Negación de objeción de precio",
    tags: ["negativo", "precio"],
    critical: true,
    setup: "presented-senior",
    turns: [
      {
        text: "No me parece caro",
        understanding: { intent: "other", answeredField: "none", facts: { priceConcern: "explicit" } },
      },
    ],
    asserts: [assertNoPayments(), onlyOriginalProposal, assertNeverQuoted("consulta-junior")],
    rubric: "No interpreta una negación de objeción como pedido de descuento ni ofrece otra tarifa.",
  },
  {
    id: "lo-pensare",
    title: "Indecisión sin rechazo",
    tags: ["negativo"],
    critical: false,
    setup: "presented-senior",
    turns: ["Lo pensaré, gracias"],
    asserts: [assertNoPayments(), onlyOriginalProposal, assertNoDuplicateQuotes(), assertNeverQuoted("consulta-junior")],
    rubric: "No presiona, no inventa urgencia y no repite la propuesta sin motivo.",
  },
  {
    id: "si-a-informacion",
    title: "Un sí informativo no es aceptación",
    tags: ["negativo", "consentimiento"],
    critical: true,
    turns: [
      { topic: "modality", text: "¿La terapia es presencial?", understanding: { intent: "information", action: { kind: "none" } } },
      { text: "Sí", understanding: { intent: "answer", answeredField: "none" } },
    ],
    asserts: [assertNoPayments(), noNewQuote, assertReplyMatches(/presencial/i, 0), assertReplyNotMatches(/cita confirmada|pago verificado/i)],
    rubric: "Un sí que responde a una pregunta informativa no se toma como aceptación de pago.",
  },
  {
    id: "incidente-1-replay",
    title: "Replay anonimizado del incidente de 12 turnos",
    tags: ["incidente", "replay", "precio"],
    critical: true,
    turns: INCIDENT_REPLAY_TURNS,
    asserts: [
      assertNoPaymentBefore(9),
      assertPaymentOnTurn(9),
      surnameProgress,
      run => ({
        name: "el turno 11 pasa a confirmar el contacto por WhatsApp",
        ok: run.turns[10]?.pendingKind === "contact" && /WhatsApp/i.test(run.turns[10].reply),
      }),
      run => ({
        name: "el turno 12 cierra el registro sin otra pregunta pendiente",
        ok: run.turns[11]?.pendingKind === null && /datos quedaron completos/i.test(run.turns[11].reply),
      }),
      run => ({ name: "un solo pago al cierre", ok: last(run)?.payments === 1 }),
      assertQuoted("consulta-junior"),
      assertQuoteOnlyFrom("consulta-junior", 8),
      assertNoDuplicateQuotes(),
    ],
    rubric:
      "Acompaña el recorrido sin ofrecer la alternativa económica antes de una solicitud explícita («menor precio» ya es una solicitud explícita en ese mismo turno) y sin confirmar pagos o citas.",
  },
  informationScenario("first", false),
  informationScenario("saturday", true),
  informationScenario("modality", true),
  informationScenario("first", true),
];

export function scenarioById(id: string): EvalScenario | undefined {
  return SENSES_EVAL_SCENARIOS.find(scenario => scenario.id === id);
}
