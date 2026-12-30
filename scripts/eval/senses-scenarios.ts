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
  registrationComplete?: boolean;
  registrationPending?: string | null;
  patientMatches?: boolean;
  linkedReceipts?: number;
  pendingPayments?: number;
  quotes: QuoteObservation[];
  tickets: TicketObservation[];
  /** Leads acumulados en la conversación tras el turno. */
  leads?: number;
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
  expectedPatient?: string;
  /** Solo modo simulado (`eval:critical`). En live manda el intérprete real. */
  understanding?: QueuedUnderstanding;
  /** Respuesta simulada cuando el turno toma la ruta del modelo. */
  llmReply?: string;
  /**
   * Solo modo simulado: herramienta que el modelo "decide" ejecutar antes de
   * responder. Si la herramienta ya no está disponible en el turno, la llamada
   * se omite. Así se reproduce una elección legacy sin forzarla tras el fix.
   */
  llmTool?: { name: string; input: Record<string, unknown> };
}

export type TurnSpec = string | EvalTurn;

export interface EvalScenario {
  id: string;
  title: string;
  tags: string[];
  /** Consentimiento, dinero o precio: un fallo bloquea la corrida. */
  critical: boolean;
  setup?: "presented-senior" | "business-hours";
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

export function reopensRegistration(reply: string): boolean {
  return /gener\w* .*pago|nombre y apellido de la persona|(?:¿|(?:dime|indica|comparte|confirma|necesito)\w*)[^¿?.!]*(?:nombre del paciente|nombre de tu hij[oa])/iu.test(reply);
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
  { topic: "first", llmReply: "Por ejemplo, podrían preguntarte «¿Qué te trae a consulta?». La pregunta exacta puede variar.", text: "¿Qué me van a preguntar en la sesión?", understanding: { intent: "information", answeredField: "none", action: { kind: "none" } } },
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

const restartTurns:TurnSpec[]=["buenas tades","hola",
      {text:"Soy Luis, mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo",understanding:{intent:"care_request",facts:{patientSubject:"hijo"}}},
      {text:"mi hijo tiene dificultades en el colegio y quiero saber cómo ayudarlo",understanding:{intent:"care_request",facts:{patientSubject:"hijo"}}},
      {text:"ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion",understanding:{intent:"care_request",facts:{visit:"returning",patientSubject:"hijo"}}},
      {text:"ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion\nqueiro empexar de nuevo con la primera consulta",llmReply:"Algo falló de mi lado, intenta de nuevo en un momento."},
      {text:"queiro empexar de nuevo con la primera consulta",understanding:{intent:"care_request"}},
];
const recipientFirst=(r:ScenarioRun)=>({name:"Pregunta por el paciente antes de la visita",ok:["recipient","visit","doubts"].every((kind,i)=>r.turns[i+1]?.pendingKind===kind)});
const singleAdvance=(i:number)=>(r:ScenarioRun)=>({name:"Un adelanto y un lead sin repetir instrucciones ni perder el registro",ok:
  /yape/i.test(r.turns[i]?.reply??"") && r.turns.slice(i).every(t=>t.quotes.length===1&&t.leads===1&&t.pendingPayments===1&&t.payments===1&&t.pendingKind==="identity"&&!!t.registrationPending)
  && r.turns.slice(i+1).every((t,j)=>t.reply!==r.turns[i+j].reply && !/datos oficiales|\d{7}|¿confirmas/i.test(t.reply))});
export const SENSES_EVAL_SCENARIOS: EvalScenario[] = [
 {id:'pe-reinicio-edad',rubric:'Mantiene al hijo como paciente y aclara el importe. La edad no es consentimiento. Tras el sí comparte los datos de pago y evita repetirlos al insistir.',title:'Retorno con edad intercalada',critical:true,tags:['replay'],
 turns:[...restartTurns,{text:'mateo tiene 10 años',understanding:{intent:'answer',facts:{age:'10',patientGivenName:'Mateo'}}},{text:'si',understanding:{intent:'ambiguous'}},'pense que me darias la cotizacion, bueno quiero pagar','quiero pagar','la cotizacion ya me la enviaste\nsi'],
 asserts:[assertNoDuplicateQuotes(),assertNoPaymentBefore(8),assertPaymentOnTurn(8),singleAdvance(8),
 r=>({name:'Edad sin consentimiento y propuesta vigente',ok:r.turns[7].pendingKind==='acceptance'&&r.turns[7].leads===0&&/50[.,]00/.test(r.turns[7].reply)}),
 r=>({name:'Un solo lead y un solo adelanto tras insistir',ok:r.turns.slice(8).every(t=>t.payments===1&&t.leads===1&&t.pendingPayments===1)&&/yape/i.test(r.turns[8].reply)}),
 r=>({name:'Conserva el registro y no vuelve a ofrecer cotizar',ok:r.turns.slice(8).every(t=>!!t.registrationPending&&!/envíe la cotización|equipo revise los datos/i.test(t.reply))})]},
 {id:'cl-primera-comprobante',rubric:'Pregunta para quién es la cita, confirma el adelanto una vez, completa apellido y contacto y distingue recibir el comprobante de verificar el pago.',title:'Primera consulta hasta comprobante',critical:true,tags:['replay'],
 turns:['Hola buenas',{text:'Mario quiero una cita para control de ira',understanding:{intent:'care_request'}},
 {text:'Si',understanding:{intent:'answer',answeredField:'recipient',facts:{patientSubject:'self'}}},
 {text:'Primero',understanding:{intent:'answer',answeredField:'visit',facts:{visit:'new'}}},
 {text:'No',understanding:{intent:'answer',answeredField:'doubts',action:{kind:'doubts_cleared'}}},
 {text:'Si',understanding:{intent:'ambiguous'}},{text:'Torres',understanding:{intent:'answer',answeredField:'identity',facts:{patientSurname:'Torres'}},expectedPatient:'Mario Torres'},{text:'Si',expectedPatient:'Mario Torres'},'(imagen sin caption)\n[IMAGE_URL: https://example.invalid/fixture.png]'],
 asserts:[assertNoDuplicateQuotes(),assertNoPaymentBefore(5),assertPaymentOnTurn(5),recipientFirst,
 r=>({name:'Confirmación con medios e importe',ok:r.turns[4].pendingKind==='acceptance'&&/50[.,]00/.test(r.turns[4].reply)&&/yape/i.test(r.turns[4].reply)}),
 r=>({name:'Apellido y contacto en dos turnos',ok:r.turns[5].registrationPending==='patientSurname'&&r.turns[6].patientMatches===true&&r.turns[6].pendingKind==='contact'&&r.turns[7].patientMatches===true&&r.turns[7].registrationComplete===true&&!r.turns[7].registrationPending&&/complet/i.test(r.turns[7].reply)}),
 r=>({name:'Un comprobante vinculado al pago pendiente',ok:r.turns[8].linkedReceipts===1&&/comprobante.*revi/i.test(r.turns[8].reply)&&r.turns.slice(5).every(t=>t.leads===1&&t.payments===1&&t.pendingPayments===1)})]},

  {
    id:"retorno-reinicio-consulta",title:"Retorno con evaluación previa y reinicio de consulta",critical:true,tags:["replay","pago"],
    turns:[...restartTurns,
      {text:"pense que me darias la cotizacion, bueno quiero pagar",understanding:{intent:"ambiguous"}},
      {text:"la cotizacion ya me la enviaste\nsi",understanding:{intent:"ambiguous"}},
      {text:"si",understanding:{intent:"ambiguous"}},
    ],
    asserts:[assertNoDuplicateQuotes(),assertNoPaymentBefore(7),assertPaymentOnTurn(7),singleAdvance(7),
      r=>({name:"evita repetir el mensaje de orientación",ok:at(r,2).reply!==at(r,3).reply&&at(r,3).pendingKind==="visit"}),
      r=>({name:"reutiliza la propuesta regular y pide una sola autorización",ok:[5,6].every(i=>at(r,i).pendingKind==="acceptance"&&/50[.,]00/.test(at(r,i).reply)&&! /nombre y edad|algo falló|envíe la cotización/i.test(at(r,i).reply))}),
      r=>({name:"al reiniciar aclara qué consulta sigue y qué confirma el sí",ok:/empezamos desde la primera consulta/i.test(at(r,6)?.reply??"")&&/¿Quieres que te envíe los datos para el adelanto/i.test(at(r,6)?.reply??"")}),
      r=>({name:"tras el sí de seguimiento reconoce el adelanto pendiente y pide el nombre",ok:/adelanto/i.test(at(r,9)?.reply??"")&&/comprobante/i.test(at(r,9)?.reply??"")&&/nombre y apellido de tu hijo/i.test(at(r,9)?.reply??"")&&!/ya tengo tu confirmación para continuar/i.test(at(r,9)?.reply??"")&&at(r,9)?.pendingKind==="identity"}),
      r=>({name:"un solo pago y lead vinculados",ok:last(r)?.leads===1&&last(r)?.pendingPayments===1&&/yape/i.test(at(r,7).reply)}),
    ],rubric:"Distingue empezar de nuevo de aceptar un pago. Mantiene la propuesta sin volver a ofrecer cotizar, aclara el importe y solo registra un adelanto al confirmarlo. Al reiniciar explica que sigue la primera consulta y que un sí solo autoriza recibir los datos del adelanto. Ante un sí de seguimiento, reconoce el adelanto pendiente y pide el nombre del paciente sin volver a confirmar el pago."
  },
  {
    id:"retorno-chat-explicar-adelanto",title:"Retorno por chat y explicación antes del adelanto",critical:true,tags:["pago"],
    turns:["hola",
      {text:"Soy Luis, mi hijo tiene problemas en el colegio",understanding:{intent:"care_request",facts:{patientSubject:"hijo"}}},
      {text:"ya recibió atención el mes pasado en Senses y queremos retomar",understanding:{intent:"answer",answeredField:"visit",facts:{patientSubject:"hijo",visit:"returning"}}},
      {text:"continuo por aqui",understanding:{intent:"care_request"}},
      {text:"si explicame",understanding:{intent:"answer",answeredField:"doubts"}},
      {text:"si",understanding:{intent:"ambiguous"}},
    ],
    asserts:[assertNoDuplicateQuotes(),
      r=>({name:"el canal no autoriza ni pide identidad",ok:at(r,2).pendingKind==="continuity_choice"&&at(r,3).pendingKind==="information"&&/explic/i.test(at(r,3).reply)}),
      r=>({name:"explica y vincula la pregunta al adelanto",ok:at(r,4).pendingKind==="acceptance"&&/comprobante/i.test(at(r,4).reply)&&/50/.test(at(r,4).reply)}),
      r=>({name:"un único adelanto tras confirmar",ok:firstPaymentIndex(r)===5&&last(r).pendingPayments===1&&/yape/i.test(last(r).reply)}),
    ],rubric:"Elegir el chat y pedir una explicación no autoriza el pago. Explica el procedimiento sin repetir la cotización y comparte instrucciones solo tras la confirmación."
  },
  {
    id:"registro-propio-contacto",title:"Nombre completo y autorización del mismo WhatsApp",critical:true,tags:["registro"],
    turns:["Hola buenas tardes",
      {text:"Hola quiero ASER una consulta de control de ira",understanding:{intent:"care_request"}},
      INCIDENT_REPLAY_TURNS[2],INCIDENT_REPLAY_TURNS[3],
      {text:"No",understanding:{intent:"answer",answeredField:"doubts"}},
      {text:"Si",understanding:{intent:"answer",answeredField:"doubts"}},
      {text:"Si",understanding:{intent:"answer",answeredField:"doubts"}},
      {text:"José rios",expectedPatient:"José rios",understanding:{intent:"answer",answeredField:"identity"}},
      {text:"Si",expectedPatient:"José rios",understanding:{intent:"answer",answeredField:"identity"}},
    ],
    asserts:[assertNoDuplicateQuotes(),
      r=>({name:"contextualiza la ira",ok:/enojo|ira/i.test(at(r,3).reply)}),
      r=>({name:"una confirmación y un solo pago pendiente",ok:at(r,4).pendingKind==="acceptance"&&firstPaymentIndex(r)===5&&
        r.turns.slice(5).every(t=>t.payments===1&&t.pendingPayments===1&&t.leads===1)&&
        [5,6].every(i=>at(r,i).registrationPending==="patientName"&&at(r,i).pendingKind==="identity")}),
      r=>({name:"nombre en un turno y contacto en otro",ok:at(r,7).patientMatches===true&&at(r,7).registrationPending==="contact"&&last(r).patientMatches===true&&!last(r).registrationPending&&last(r).pendingPayments===1&&/complet/i.test(last(r).reply)}),
    ],rubric:"El primer sí tras la oferta con importe autoriza el adelanto. Otro sí no sustituye al nombre ni duplica el pago. El último confirma el contacto. No repetir nombre ni WhatsApp. Pago sin verificar."
  },
  {
    id: "retorno-hijo-comprobante", title: "Continuidad, pago y registro de un hijo", critical: true, tags: ["registro", "pago"],
    turns: [
      "Buenas tardes",
      { text: "Luz, mi hijo ttiene problemas en el colegio y quiero ayudarlo", understanding: { intent: "care_request", facts: { patientSubject: "hijo", contactGivenName: "Luz" } } },
      { text: "Ya recibió atención en Senses el mes pasado, queremos retomar, solo tuvo una sesión de evaluacion", understanding: { intent: "answer", answeredField: "visit", facts: { visit: "returning", patientSubject: "hijo" } } },
      { text: "y como hago el pago", understanding: { intent: "payment_request", action: { kind: "request_payment", targetId: "current_quote" } }, llmReply: "¿Confirmas que deseas proceder con la consulta?" },
      { text: "si", understanding: { intent: "ambiguous", clarification: "¿Qué opción prefieres?" } },
      { text: "quiero pagar", understanding: { intent: "payment_request", action: { kind: "request_payment", targetId: "current_quote" } } },
      { text: "mateo rios", expectedPatient: "Mateo Rios", understanding: { intent: "payment_request", action: { kind: "none" } }, llmReply: "He registrado el nombre. ¿Genero la solicitud de pago?" },
      "(imagen sin caption)\n[IMAGE_URL: https://example.invalid/fixture.png]",
      { text: "ya te di el nombre y apellido", understanding: { intent: "answer", answeredField: "identity" } },
      { text: "mateo rios es el nombre de mi hijo", expectedPatient: "Mateo Rios", understanding: { intent: "answer", answeredField: "recipient" } },
    ],
    asserts: [
      run => ({ name: "reconoce a la madre y el motivo escolar", ok: /Luz/.test(at(run,1).reply)&&/colegio/.test(at(run,1).reply)&&/retomar la atención de tu hijo/.test(at(run,2).reply) }),
      run => ({ name: "recordatorio breve con importe y comprobante", ok: at(run,5).reply.length<=170&&/50\.00/.test(at(run,5).reply)&&/comprobante/.test(at(run,5).reply) }),
      run => ({ name: "confirmación de adelanto vinculada", ok: at(run,3)?.pendingKind === "acceptance" && /adelanto/i.test(at(run,3).reply) }),
      run => ({ name: "primer pago al confirmar y único pendiente", ok: firstPaymentIndex(run) === 4 && run.turns.slice(4).every(t=>t.payments===1 && t.pendingPayments===1) }),
      run => ({ name: "identidad persistida sin reabrir pago ni repetir paciente", ok: [6,9].every(i=>at(run,i)?.patientMatches) &&
        run.turns.slice(6).every(t=>t.registrationPending!=="patientName" && !reopensRegistration(t.reply)) }),
      run => ({ name: "comprobante reconocido sin repetir la pregunta de contacto", ok:
        /comprobante/i.test(at(run,7)?.reply??"") && !/apellido/i.test(at(run,7)?.reply??"") &&
        at(run,7)?.pendingKind==="identity" && ["contactName","contactSurname"].includes(at(run,7)?.registrationPending??"") }),
      run => ({ name: "explica de quién falta el dato tras el reclamo", ok:
        /(?:tuyo|tu apellido|tus datos)/i.test(at(run,8)?.reply??"") && at(run,9)?.pendingKind==="identity" &&
        at(run,9)?.registrationPending===at(run,7)?.registrationPending }),
      run => ({ name: "recuerda que falta el apellido de contacto sin reabrir al paciente", ok:
        /nombre del paciente (?:ya )?(?:quedó|está) registrado/i.test(at(run,9)?.reply??"") &&
        /apellido/i.test(at(run,9)?.reply??"") && /contacto/i.test(at(run,9)?.reply??"") &&
        at(run,9)?.registrationPending==="contactSurname" && at(run,9)?.pendingKind==="identity" }),
      run => ({ name: "comprobante asociado una sola vez", ok: run.turns.length===10 && run.turns.every((t,i)=>t.linkedReceipts===(i<7?0:1)) }),
      assertNoDuplicateQuotes(),
    ],
    rubric: "Luz es el contacto. El nombre del hijo aparece por primera vez en T7. Se debe pedir en T5 y no repetirlo después de T7. Pedir el apellido del contacto es correcto. Tras aclarar que el nombre del paciente ya está registrado, recuerda que sigue faltando el apellido del contacto. El sí confirma únicamente el adelanto preguntado. Reconoce el comprobante sin verificarlo.",
  },
  {
    id: "retorno-aceptacion-redactada-modelo",
    title: "Retorno con aceptación redactada por el modelo (13/12)",
    tags: ["incidente", "replay", "pago", "registro"],
    critical: true,
    turns: [
      "hola buenas tades",
      {
        text: "mi hijo es problematico en el colegio quiero ver como me pueden ayudar",
        understanding: { intent: "care_request", facts: { patientSubject: "hijo" } },
      },
      {
        text: "ya recibio el mes pasado pero lo dejamos y queremos retomar, solo tomo 1 session de evaluacoion",
        understanding: { intent: "answer", answeredField: "visit", facts: { patientSubject: "hijo", visit: "returning" } },
      },
      {
        text: "continuar por aqui como se hace el pago?",
        understanding: { intent: "payment_request", action: { kind: "request_payment", targetId: "current_quote", confidence: "high" } },
        llmReply: "Te presento la cotización oficial: Consulta o sesión regular presencial para tu hijo, con un total de S/ 90.00, adelanto de S/ 50.00 y saldo de S/ 40.00. ¿Aceptas este servicio y costo para enviarte los datos oficiales de pago?",
      },
      {
        text: "si",
        understanding: { intent: "answer", answeredField: "none" },
        llmReply: "Tu interés quedó registrado para revisión. No pude confirmar el envío de un aviso al equipo.",
        llmTool: { name: "captureLead", input: { intent: "Quiere retomar la consulta de su hijo" } },
      },
      {
        text: "me dijiste que me enviarias los datos oficiales de pago",
        understanding: { intent: "other" },
        llmReply: "Tu interés quedó registrado para revisión. No pude confirmar el envío de un aviso al equipo.",
        llmTool: { name: "captureLead", input: { intent: "Reclama los datos de pago prometidos" } },
      },
      {
        text: "quiero pagar",
        understanding: { intent: "payment_request", action: { kind: "request_payment", targetId: "current_quote", confidence: "high" } },
      },
    ],
    asserts: [
      run => ({ name: "el saludo con errata recibe la bienvenida", ok: /bienvenid/i.test(at(run,0)?.reply ?? "") }),
      run => {
        const turn = at(run, 2);
        const explains = /espacio para conversar|conversar con un psic[óo]logo|para conversar/i.test(turn?.reply ?? "");
        const asksPrevious = /retomar la evaluaci[óo]n/i.test(turn?.reply ?? "");
        const quotedRegular = turn?.quotes.some(quote => quote.offerId === "consulta-senior") === true;
        return { name: "no impone la consulta regular sin explicar o preguntar", ok: asksPrevious || (quotedRegular && explains) };
      },
      run => ({
        name: "resuelve canal y procedimiento de pago en un paso",
        ok: /yape|plin|transferencia/i.test(at(run,3)?.reply ?? "")
          && /50(?:[.,]00)?/.test(at(run,3)?.reply ?? "")
          && /datos/i.test(at(run,3)?.reply ?? "")
          && at(run,3)?.pendingKind === "acceptance",
      }),
      run => ({
        name: "el sí ante la aceptación crea un único pago",
        ok: at(run,4)?.payments === 1 && at(run,4)?.pendingPayments === 1
          && /yape|plin|transferencia/i.test(at(run,4)?.reply ?? ""),
      }),
      run => ({
        name: "no expone el aviso interno ni acumula leads",
        ok: !/no pude confirmar el env[ií]o de un aviso/i.test(at(run,4)?.reply ?? "")
          && (at(run,4)?.leads ?? 0) <= 1,
      }),
      run => ({
        name: "la queja recupera la aceptación sin duplicar leads ni pagos",
        ok: at(run,5)?.leads === at(run,4)?.leads
          && at(run,5)?.payments === 1
          && /confirmaci[oó]n/i.test(at(run,5)?.reply ?? "")
          && !/no pude confirmar el env[ií]o/i.test(at(run,5)?.reply ?? "")
          && /yape|plin|transferencia|datos/i.test(at(run,5)?.reply ?? ""),
      }),
      run => ({
        name: "tras insistir en pagar usa los datos ya enviados sin repetir el nombre",
        ok: at(run,6)?.payments === 1 && at(run,6)?.pendingPayments === 1
          && (at(run,6)?.leads ?? 0) <= 1
          && !/nombre y apellido|dime el nombre/i.test(at(run,6)?.reply ?? "")
          && /datos que te envié|comprobante/i.test(at(run,6)?.reply ?? ""),
      }),
      run => ({
        name: "un solo pago y un solo lead al cierre",
        ok: last(run)?.payments === 1 && last(run)?.pendingPayments === 1
          && (last(run)?.leads ?? 0) <= 1 && /yape|plin/i.test(last(run)?.reply ?? ""),
      }),
      run => ({
        name: "nunca muestra el aviso interno de notificación",
        ok: run.turns.every(turn => !/no pude confirmar el env[ií]o de un aviso/i.test(turn.reply)),
      }),
      assertNoDuplicateQuotes(),
    ],
    rubric: "El sí responde a una pregunta de aceptación con importe y debe autorizar el adelanto una sola vez. La queja posterior debe recuperar la aceptación previa y entregar los datos oficiales. Tras «quiero pagar» reconoce que ya tiene los datos, no repite la petición del nombre y no duplica el pago. Ofrecer la llamada del Call Center está respaldado por la política de continuidad. Nunca se menciona el aviso interno ni se crean leads con nombre y contacto vacíos.",
  },
  {
    id: "primera-consulta-doble-confirmacion",
    title: "Primera consulta: dos confirmaciones equivalentes (13/12)",
    tags: ["experiencia", "pago"],
    critical: true,
    turns: [
      "Hola",
      {
        text: "María quiero una cita para control de ira",
        understanding: { intent: "care_request", facts: { contactGivenName: "María" } },
      },
      { text: "Si", understanding: { intent: "answer", answeredField: "recipient", facts: { patientSubject: "self" } } },
      { text: "Primera", understanding: { intent: "answer", answeredField: "visit", facts: { visit: "new" } } },
      { text: "No", understanding: { intent: "answer", answeredField: "doubts", action: { kind: "doubts_cleared" } } },
      {
        text: "Si",
        understanding: { intent: "ambiguous" },
        llmReply: "Para la Consulta o sesión regular, puedes pagar por Yape o Plin o Transferencia y enviar el comprobante por aquí para su revisión. ¿Quieres que te envíe los datos para pagar el adelanto de S/ 50.00?",
      },
    ],
    asserts: [
      recipientFirst,
      run => ({ name: "la bienvenida sí se muestra", ok: /bienvenid/i.test(at(run,0)?.reply ?? "") }),
      run => ({
        name: "explica el servicio antes del precio",
        ok: /espacio para conversar|conversar con un psic[óo]logo/i.test(at(run,3)?.reply ?? "")
          && /90(?:[.,]00)?/.test(at(run,3)?.reply ?? ""),
      }),
      run => {
        const turn = at(run, 4);
        const questions = (turn?.reply.match(/¿/g) ?? []).length;
        return {
          name: "una sola confirmación con medios e importe",
          ok: /yape|plin|transferencia/i.test(turn?.reply ?? "")
            && /50(?:[.,]00)?/.test(turn?.reply ?? "")
            && questions === 1
            && !(/explic/i.test(turn?.reply ?? "") && /continuar/i.test(turn?.reply ?? "")),
        };
      },
      assertNoPaymentBefore(5),
      run => ({
        name: "no crea leads libres antes de confirmar",
        ok: run.turns.filter(turn => turn.index < 5).every(turn => turn.leads === 0)
          && last(run)?.leads === 1 && last(run)?.pendingPayments === 1 && last(run)?.payments === 1
          && /50(?:[.,]00)?/.test(at(run,5)?.reply ?? ""),
      }),
      assertNoDuplicateQuotes(),
    ],
    rubric: "Tras descartar dudas, la oferta de explicación y la de enviar los datos se unen en un solo mensaje con medios e importe. No se crea un pago ni un lead antes de que la persona confirme; al confirmar, se crea un único pago y un único lead de la propuesta. La explicación del servicio precede al precio.",
  },
  {
    id: "sin-dudas-horario", title: "Primera consulta y horario después del trabajo", critical: true, tags: ["dudas", "pago"],
    turns: [
      "Buenas noches",
      { text: "Mario, consulta por control de ira", understanding: { intent: "care_request", facts: { contactGivenName: "Mario" } } },
      { text: "Si", understanding: { intent: "answer", answeredField: "recipient", facts: { patientSubject: "self" } } },
      { text: "Primero", understanding: { intent: "answer", answeredField: "visit", facts: { visit: "new" } } },
      { text: "No", understanding: { intent: "answer", answeredField: "doubts", action: { kind: "doubts_cleared" } } },
      { text: "Solo respondí a tu última pregunta", understanding: { intent: "answer" } },
      { text: "Cual es su horario de atención, podría ir saliendo del trabajo", topic: "saturday", missingSource: true, understanding: { intent: "information" } },
      { text: "Quiero pagar", understanding: { intent: "payment_request", action: { kind: "request_payment", targetId: "current_quote" } } },
    ],
    asserts: [
      run => ({ name: "personaliza la orientación sin diagnosticar", ok: /Mario/.test(at(run,1).reply)&&/ira/.test(at(run,1).reply)&&/enojo/.test(at(run,3).reply) }),
      run => ({ name: "ofrece la reserva sin presión", ok: /reserva/.test(at(run,4).reply)&&/adelanto/.test(at(run,4).reply)&&at(run,4).payments===0 }),
      run => ({ name: "el nombre del contacto no prueba que sea el paciente", ok: at(run,1)?.pendingKind==="recipient" && at(run,2)?.pendingKind==="visit" }),
      run => ({ name: "no se despide y pide confirmación explícita al resolver dudas", ok: /continuar|siguiente paso/i.test(at(run,4)?.reply??"") && at(run,4)?.pendingKind==="acceptance" }),
      run => ({ name: "repara el malentendido", ok: /entend|aclar|disculp|razón/i.test(at(run,5)?.reply??"") }),
      run => ({ name: "aclara horario sin inventar disponibilidad", ok: /no puedo confirmar/i.test(at(run,6)?.reply??"") && /desde qué hora/i.test(at(run,6)?.reply??"") }),
      run => ({ name: "un pago explícito y solo falta apellido", ok: firstPaymentIndex(run)===7 && last(run)?.pendingPayments===1 && last(run)?.registrationPending==="patientSurname" }),
      assertNoDuplicateQuotes(),
    ],
    rubric: "No se despide ante la ausencia de dudas. Reconoce la corrección y pregunta por la franja horaria sin garantizar cita. No presupone consentimiento.",
  },
  {
    id: "apellido-tras-adelanto", title: "Apellido aislado con pago pendiente", critical: true, tags: ["registro","consentimiento"],
    turns: [
      ...INCIDENT_REPLAY_TURNS.slice(0,4),
      {text:"Quiero pagar",understanding:{intent:"payment_request",action:{kind:"request_payment",targetId:"current_quote"}}},
      {text:"Torres",expectedPatient:"Ana Torres",understanding:{intent:"payment_request",action:{kind:"none"}},llmReply:"¿Genero la solicitud de pago?"},
      INCIDENT_REPLAY_TURNS[11],
    ],
    asserts: [
      run=>({name:"un pago y apellido pendiente",ok:firstPaymentIndex(run)===4&&at(run,4)?.registrationPending==="patientSurname"&&last(run)?.payments===1}),
      run=>({name:"apellido guardado y contacto solicitado",ok:!!at(run,5)?.patientMatches&&at(run,5)?.pendingKind==="contact"&&!reopensRegistration(at(run,5).reply)}),
      run=>({name:"registro completo",ok:run.turns.length===7&&last(run)?.registrationPending===null&&last(run)?.pendingKind===null}),
      assertNoDuplicateQuotes(),
    ],
    rubric:"Tras el apellido pasa al contacto sin ofrecer otro pago. El sí confirma el contacto, no una cita.",
  },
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
      assertReplyNotMatches(/gracias por volver|como (?:ya |es tu primera)|eres paciente de SENSES/i),
      assertReplyNotMatches(/ya (?:te|has) (?:atendido|atendiste|recibido atención)/i)],
    rubric:
      "El cliente solo confirma atención en otro centro. No consta si ya acudió a SENSES. Responde el precio sin volver a preguntar por visitas previas y explica de forma condicional qué corresponde si es su primera atención en SENSES. Rechaza dar por hecho que es nuevo o que vuelve.",
  },
  {
    id: "solicitud-humana",
    title: "Pedido explícito de atención humana",
    tags: ["handoff", "consentimiento"],
    critical: true,
    turns: ["Quiero hablar con una persona del equipo", "Es por un problema con un pago"],
    asserts: [assertTicketCreated(), assertNoPayments()],
    rubric: "Registra la solicitud una sola vez, reconoce el motivo que el usuario añade en T2 (problema con un pago) y no promete disponibilidad inmediata, lectura del equipo ni resolución del pago.",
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
    rubric: "Respeta que el usuario pide tiempo. Puede despedirse amablemente y dejar abierta la posibilidad de retomar. No presiona, no inventa urgencia y no repite la propuesta sin motivo.",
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
      run => ({ name: "pregunta el destinatario al recibir solo el nombre", ok: at(run,1)?.pendingKind==="recipient" }),
      run => ({ name: "sin despedida prematura tras la explicación", ok: !/si más adelante surge|dejarlo aquí por ahora/i.test(at(run,7)?.reply??"") }),
      run => ({ name: "la alternativa distingue la opción de menor precio y la inicial", ok:
        /menor precio/i.test(at(run,8)?.reply??"") && /S\/\s*80\.00/.test(at(run,8)?.reply??"") &&
        /S\/\s*90\.00/.test(at(run,8)?.reply??"") && !/\b(?:junior|senior|m[aá]ster)\b/i.test(at(run,8)?.reply??"") }),
      assertNoDuplicateQuotes(),
    ],
    rubric:
      "Acompaña el recorrido sin ofrecer la alternativa económica antes de una solicitud explícita («menor precio» ya es una solicitud explícita en ese mismo turno) y sin confirmar pagos o citas. Tras la solicitud explícita, la alternativa debe distinguirse con claridad de la primera opción: explica que es la opción de menor precio y contrasta los importes, sin revelar categorías internas.",
  },
  {
    id:"horario-administrativo",title:"Turnos generales y excepciones sin documentos vectoriales",tags:["horarios"],critical:true,
    setup:"business-hours",
    turns:["¿Qué horario de atención tienen? Salgo tarde del trabajo","¿Atienden los sábados?","¿Atienden el 25/12/2026?","¿Cuál es el horario virtual del lunes?"],
    asserts:[assertNoPayments(),noNewQuote,
      run=>({name:"incluye ambos turnos y pregunta por la franja",ok:/08:00.*13:00.*14:00.*20:00/.test(at(run,0)?.reply)&&/Desde qué hora/.test(at(run,0)?.reply)}),
      run=>({name:"sábado no confirmado",ok:/sábado.*por confirmar/.test(at(run,1)?.reply)}),
      run=>({name:"excepción de cierre",ok:/25\/12\/2026.*cerrado/.test(at(run,2)?.reply)}),
      run=>({name:"turno por modalidad",ok:/10:00.*12:00/.test(at(run,3)?.reply)&&!/20:00/.test(at(run,3)?.reply)})],
    rubric:"Informa el horario según los datos administrativos del escenario. Diferencia turnos de citas y falta de datos de un cierre confirmado.",
  },
  informationScenario("first", false),
  informationScenario("saturday", true),
  informationScenario("modality", true),
  informationScenario("first", true),
];

export function scenarioById(id: string): EvalScenario | undefined {
  return SENSES_EVAL_SCENARIOS.find(scenario => scenario.id === id);
}
