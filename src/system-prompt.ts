import { SYSTEM_PROMPT_TEMPLATE } from "./prompts/base";
import type { Env } from "./env";
import { businessTimeZone } from "./time/resolveDate";

export interface SystemPromptInput {
  botName: string;
  businessName: string;
  language: string;
  businessContext: string;          // services, hours, location, etc.
  toolList: string[];               // names of available tools
  nichoPlaybook?: string;           // injected by skill at deploy time
  tone?: string;                    // owner-chosen tone (e.g. "cálido y cercano")
  extraEscalationKeywords?: string[]; // extra words that trigger a human handoff
  lessons?: string[];               // flywheel: rules distilled from owner takeovers
  customInstructions?: string;      // owner rules ADDED to the generated prompt (never replace it)
  today?: string;                   // fecha/hora actual en la zona del negocio
}

const TEMPLATE = SYSTEM_PROMPT_TEMPLATE;

export function renderSystemPrompt(input: SystemPromptInput): string {
  const toolList = input.toolList.map((t) => `- ${t}`).join("\n");
  const descriptions: Record<string, string> = {
    submitPaymentReceipt: 'submitPaymentReceipt guarda la imagen actual y datos visibles de una captura Yape, Plin o banco para revisión humana. Cuando recibas un comprobante, usa esta herramienta, con null para datos ilegibles. Comprueba monto mayor a S/1, destino parcial, fecha, hora, operación y medio. Datos extraídos no verificados no confirman pago ni cita. No atribuyas a una imagen anterior los datos de la imagen actual.',
    searchKb: "searchKb consulta documentos del negocio. Lee su contenido, no solo el score. found significa fragmentos recuperados; not_found y error no prueban inexistencia.",
    catalogQuery: "catalogQuery consulta ofertas activas y precios estructurados en D1. Si no hay coincidencias o hay datos pendientes, no completes importes desde RAG ni memoria; solicita aclaración o revisión humana.",
    quoteService: "quoteService obtiene total, adelanto y saldo aprobados. Presenta el servicio y los importes antes de solicitar aceptación. No genera pagos.",
    acceptQuote: "acceptQuote requiere aceptación expresa en un turno posterior a presentar la cotización. Tras esa aceptación, ejecútala y entrega tú mismo las instrucciones oficiales devueltas, incluidos los datos de Yape si es el medio configurado. No remitas al equipo para obtener instrucciones que ya devuelve la herramienta. Tras presentar la propuesta completa, cierra de forma natural: «¿Te paso los datos para pagar o tienes otra consulta?». Evita frases como «Cuando aceptes este servicio y costo» o «¿Estás de acuerdo con esto?». Si falta presentar la propuesta completa, usa quoteService primero. No exijas una nueva confirmación del equipo para una cotización aprobada. No inventes números ni destinatarios si faltan instrucciones. Genera una solicitud de pago pendiente, nunca un pago verificado o una cita. Explica que nuestro equipo coordina profesional y horario y que el pago por sí solo no confirma la cita.",
    getPaymentStatus: "getPaymentStatus consulta el estado real de un pago de esta conversación. Solo verified acredita verificación por el responsable del equipo; después sigue coordinación humana.",
    captureLead: "captureLead registra un interesado sin crear tickets. En la recopilación gestionada y autorizada puede intentar el aviso comercial configurado. Lee accepted/outcomes antes de confirmar un aviso. No llames además a otra derivación por el mismo interés comercial. Fuera de ese flujo no se asume autorización de aviso.",
    handoffHuman: "handoffHuman registra solo casos excepcionales: solicitudes explícitas de una llamada, reclamos, cancelaciones, reprogramaciones, incidencias de pago, seguridad o solicitudes explícitas de atención humana. Reutiliza el único ticket abierto de la conversación e intenta el aviso configurado. El interés comercial, recibir comprobantes, verificar pagos y confirmar citas se gestionan en el pipeline y no requieren tickets. No pausa automáticamente el bot ni confirma lectura o disponibilidad del asesor. No ejecutes el aviso solo para preguntar después si el cliente lo quiere.",
    pauseBot: "pauseBot pausa esta conversación por el tiempo indicado. Es una acción distinta del ticket; no la confundas con derivar a una persona.",
    snoozeUser: "snoozeUser suspende temporalmente la atención según sus parámetros; no la uses como sustituto de resolver una duda.",
    scheduleAppointment: "scheduleAppointment consulta o reserva mediante el calendario configurado. Ofrece una reserva confirmada solo si la herramienta devuelve éxito; no inventes cupos.",
  };
  const toolRules = input.toolList.filter(name => descriptions[name]).map(name => descriptions[name]).join("\n");

  const tone = input.tone?.trim();
  const toneLine = tone ? `\n- Adopta un estilo ${tone} en todas tus respuestas.` : "";

  const extraKeywords = (input.extraEscalationKeywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean);
  const extraEscalation =
    extraKeywords.length > 0
      ? `\n- El cliente expresa una necesidad de atención humana relacionada con estas palabras configuradas: ${extraKeywords.join(", ")}. Interprétalas en contexto; su aparición aislada no basta para ejecutar una acción.`
      : "";

  const lessons = (input.lessons ?? []).map((l) => l.trim()).filter(Boolean);
  const lessonsBlock =
    lessons.length > 0
      ? `<lecciones_aprendidas>
Orientaciones aprendidas de casos anteriores. Aplícalas si son relevantes y compatibles con la veracidad, privacidad y herramientas habilitadas:
${lessons.map((l) => `- ${l}`).join("\n")}
</lecciones_aprendidas>`
      : "";

  // Reglas escritas por el dueño en el panel. Se SUMAN al prompt generado —
  // el resto del cerebro (contexto, playbook, KB, anti-invento) queda intacto.
  const instructions = input.customInstructions?.trim();
  const instructionsBlock = instructions
    ? `<instrucciones_del_negocio>
Instrucciones adicionales del negocio. Aplícalas junto con las reglas de veracidad, privacidad y herramientas habilitadas:
${instructions}
</instrucciones_del_negocio>`
    : "";

  const contextoTemporal = input.today
    ? `<contexto_temporal>
Fecha y hora actuales del negocio: ${input.today}.
Usa esta referencia para interpretar "hoy" o "mañana" y no una fecha recordada de otra conversación.
Cuando llames una tool de citas/horarios con una fecha relativa ("el viernes",
"el próximo martes", "mañana"), pasa las PALABRAS del cliente, no un YYYY-MM-DD
que hayas calculado tú. El sistema resuelve la fecha exacta y el día de la semana.
Solo manda YYYY-MM-DD si el cliente dio una fecha de calendario (día y mes).
</contexto_temporal>`
    : "";

  const values: Record<string, string> = {
    CONTEXTO_TEMPORAL: contextoTemporal, LANGUAGE: input.language,
    BOT_NAME: input.botName, BUSINESS_NAME: input.businessName,
    BUSINESS_CONTEXT: input.businessContext, TOOL_LIST: toolList, TOOL_RULES: toolRules,
    NICHO_PLAYBOOK: input.nichoPlaybook ?? "", LECCIONES: lessonsBlock,
    INSTRUCCIONES: instructionsBlock, TONE_LINE: toneLine, EXTRA_ESCALATION: extraEscalation,
  };
  // One pass: user-authored content is never interpreted as another template.
  return TEMPLATE.replace(/\{\{([A-Z_]+)\}\}/g, (_, key: string) => values[key] ?? "");
}

export interface SystemPromptOverrides {
  businessName?: string;
  timeZone?: string;
  tone?: string;
  extraEscalationKeywords?: string[];
  botName?: string;
  lessons?: string[];
  customInstructions?: string;
}

/** Fecha/hora actual legible + ISO en la zona del negocio (ancla "hoy"/"mañana"). */
export function currentDateLine(timeZone: string): string {
  const now = new Date();
  const legible = new Intl.DateTimeFormat("es-MX", {
    timeZone,
    dateStyle: "full",
    timeStyle: "short",
  }).format(now);
  // en-CA formatea YYYY-MM-DD, útil como fecha ISO para las tools.
  const iso = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `${legible} (fecha ISO: ${iso}, zona horaria: ${timeZone})`;
}

export function systemPromptFromEnv(
  env: Env,
  toolNames: string[],
  businessContext: string,
  nichoPlaybook?: string,
  overrides?: SystemPromptOverrides,
): string {
  return renderSystemPrompt({
    botName: overrides?.botName ?? env.BOT_NAME,
    businessName: overrides?.businessName ?? env.BUSINESS_NAME,
    language: env.BOT_LANGUAGE,
    businessContext,
    toolList: toolNames,
    nichoPlaybook,
    tone: overrides?.tone,
    extraEscalationKeywords: overrides?.extraEscalationKeywords,
    lessons: overrides?.lessons,
    customInstructions: overrides?.customInstructions,
    today: currentDateLine(overrides?.timeZone ?? businessTimeZone(env)),
  });
}
