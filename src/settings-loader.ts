import { commercialGuidance } from './commerce/advice';
import type { Env } from "./env";
import { Db } from "./db/client";
import { SettingsRepo, SETTING_KEYS } from "./db/settings";
import { systemPromptFromEnv } from "./system-prompt";
import { renderBusinessContext } from "./businessContext";
import { getBufferMs } from "./config";
import { getNiche } from "./niches";
import type { LlmOverrides } from "./llm/provider";
import { identityFrom, type BusinessIdentity } from "./identity";

export type ModelOverride = "auto" | "haiku" | "sonnet";

export interface AgentConfig {
  sensesCommercial: boolean;
  identity: BusinessIdentity;
  systemPrompt: string;
  bufferMs: number;
  maxChunks: number;
  interChunkDelayMs: number;
  modelOverride: ModelOverride;
  botPaused: boolean;
  /** Tool names still enabled after applying the dashboard's disabled_tools. */
  enabledToolNames: string[];
  /** Sampling temperature (0-1). undefined = use the provider default. */
  temperature?: number;
  /** Monthly AI budget (USD). undefined = no cap. */
  monthlyBudgetUsd?: number;
  /** Operational model configuration; no database credentials. */
  llm: LlmOverrides;
}

/** Legacy compatibility: database model settings are no longer consumed. */
export function llmOverridesFrom(_settings: Record<string, string>): LlmOverrides {
  return {};
}

/** Operational configuration only; credentials come exclusively from Worker secrets. */
export async function loadLlmOverrides(env: Env): Promise<LlmOverrides> {
  return {
    fallbackProvider: env.LLM_FALLBACK_PROVIDER ?? "none",
    fallbackModel: env.LLM_FALLBACK_MODEL,
    timeoutMs: Math.min(120_000, Math.max(5000, Number(env.LLM_TIMEOUT_MS) || 20_000)),
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function parseIntOr(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

function normalizeModelOverride(value: string | undefined): ModelOverride {
  if (value === "haiku" || value === "sonnet" || value === "auto") return value;
  return "auto";
}

function parseCsvList(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Resolve the effective agent config by overlaying D1 `settings` on top of env
 * defaults. Anything empty/absent in settings falls back to the env/default.
 */
export async function resolveAgentConfig(env: Env, toolNames: string[]): Promise<AgentConfig> {
  const repo = new SettingsRepo(new Db(env.DB));
  const settings = await repo.all();

  const get = (key: string): string | undefined => {
    const v = settings[key];
    return v !== undefined && v.trim() !== "" ? v : undefined;
  };

  // Niche pack activo (BOT_NICHE). Aporta el playbook del giro y un tono por
  // defecto; ambos se pueden sobreescribir desde el panel.
  const niche = getNiche(env);

  const systemPromptOverride = get(SETTING_KEYS.systemPromptOverride);
  // Reglas del dueño que se SUMAN al prompt GENERADO (mismo trato que las
  // lecciones): con un override manual activo no aplican — el override es
  // "úsalo tal cual", y el panel lo advierte junto al campo.
  const customInstructions = get(SETTING_KEYS.customInstructions);
  const businessContext = get(SETTING_KEYS.businessContext) ?? renderBusinessContext();
  const identity = identityFrom(settings, env);
  // Tono elegido en el panel gana; si no hay, el tono por defecto del nicho.
  const tone = get(SETTING_KEYS.tone) ?? (niche.defaultTone || undefined);
  const escalationKeywords = parseCsvList(get(SETTING_KEYS.escalationKeywords));

  // Flywheel lessons (JSON array). Only injected into the GENERATED prompt —
  // a manual override replaces the whole prompt, lessons included.
  let lessons: string[] = [];
  try {
    const parsed = JSON.parse(get(SETTING_KEYS.learnedLessons) ?? "[]");
    if (Array.isArray(parsed)) lessons = parsed.filter((l) => typeof l === "string");
  } catch { /* malformed setting — ignore */ }

  // Dashboard tool toggles: the prompt only advertises the enabled tools, so
  // the model never tries to call something that was turned off.
  const disabledTools = parseCsvList(get(SETTING_KEYS.disabledTools));
  const sensesCommercial = true; // Permanent SENSES commercial policy.
  const enabledToolNames = toolNames.filter((n) => !disabledTools.includes(n) && !(sensesCommercial && n === 'scheduleAppointment'));

  let systemPrompt =
    systemPromptOverride ??
    systemPromptFromEnv(env, enabledToolNames, businessContext, niche.playbook || undefined, {
      tone,
      extraEscalationKeywords: escalationKeywords,
      botName: identity.botName,
      businessName: identity.businessName,
      timeZone: identity.timeZone,
      lessons,
      customInstructions,
    });

  // Read availability every turn, without exposing payment details before consent.
  // This also corrects stale claims in conversation history or retrieved documents.
  if (sensesCommercial && enabledToolNames.includes('acceptQuote')) {
    const configured = !!get('commercial_payment_instructions')?.trim();
    systemPrompt += `\n<estado_actual_de_pago>\n${configured
      ? 'Las instrucciones oficiales de pago SÍ están configuradas en el panel y el asistente puede entregarlas mediante acceptQuote después de la aceptación. Si preguntan si tienes los datos, incluso con expresiones como “¿ahora los tienes?” o “¿ahora los dispones?”, confirma que sí puedes proporcionarlos después de aceptar el servicio y el costo. No afirmes que faltan ni que solo el equipo puede entregarlos. Corrige cualquier afirmación anterior contraria del historial o del conocimiento recuperado.'
      : 'Las instrucciones oficiales de pago NO están configuradas actualmente. Explica esa limitación si preguntan por el pago; no inventes datos ni solicites una transferencia.'}
Antes de entregar datos, identifica el servicio, consulta el catálogo y presenta la cotización completa con quoteService; pide aceptación expresa en un mensaje posterior. Si ya presentaste una cotización vigente y la persona acepta, ejecuta acceptQuote y entrega sus instrucciones. Una pregunta sobre disponibilidad de datos no es aceptación. No vuelvas a preguntar por el servicio si ya está identificado. No confirmes pago ni cita: Caja verifica el pago y nuestro equipo coordina profesional y horario.
</estado_actual_de_pago>`;
  }

  if(sensesCommercial)systemPrompt+='\n'+commercialGuidance;
  systemPrompt+='\n<fuentes_del_servicio>Los campos vigentes del catálogo prevalecen para modalidad, sesiones, inclusiones contratadas, precio y adelanto. Si la modalidad ya indica Presencial, informa que la atención es presencial; no la presentes como pendiente de confirmación ni sugieras otra modalidad sin respaldo. La coordinación humana del profesional y horario no cambia la modalidad definida. Consulta catalogQuery cuando necesites datos de un servicio que aún no están disponibles en el turno. No reutilices como evidencia afirmaciones anteriores del asistente ni asumas que la duración de una consulta se aplica a otros servicios.</fuentes_del_servicio>';
  systemPrompt+=`\n<avance_comercial>El objetivo es facilitar la contratación y el adelanto cuando la persona desea avanzar, sin presionarla. No conviertas una solicitud ordinaria de servicios en una derivación para recopilar contactos. Primero aclara solo los datos indispensables, consulta catalogQuery y, cuando el servicio esté identificado, ejecuta quoteService y presenta servicio, modalidad, precio total, adelanto y saldo. Invita con una sola pregunta a aceptar el servicio y costo. Después de una aceptación expresa posterior, ejecuta acceptQuote y entrega sus instrucciones oficiales. Solicitar datos de contacto no reemplaza cotizar ni cobrar el adelanto. No prometas registrar interés o confirmar cuándo el equipo contactará sin una acción que lo respalde. Si el historial ya tomó ese desvío, retoma la necesidad actual sin tratar un sí a coordinación como aceptación de un precio no presentado. Para temas de pareja, aclara si asistirá una persona o ambos; no asumas atención conjunta. Si es individual, aplica la consulta regular; si es conjunta y solicita ese servicio, consulta Atención familiar y de pareja, sin imponer una consulta individual previa. La falta de horarios confirmados no impide informar ni cotizar un servicio con datos vigentes; no confirmes citas. Respeta las derivaciones obligatorias por continuadores, solicitudes explícitas de humano, seguridad y excepciones. Nunca envíes datos de pago sin cotización y aceptación válidas ni inventes condiciones faltantes.</avance_comercial>`;

  const bufferSecondsRaw = get(SETTING_KEYS.bufferSeconds);
  const bufferMs =
    bufferSecondsRaw !== undefined
      ? Math.max(1000, parseIntOr(bufferSecondsRaw, 1) * 1000)
      : getBufferMs(env);

  const maxChunks = clamp(parseIntOr(get(SETTING_KEYS.maxChunks), 3), 1, 5);
  const interChunkDelayMs = clamp(parseIntOr(get(SETTING_KEYS.interChunkDelayMs), 1000), 0, 5000);
  const modelOverride = normalizeModelOverride(get(SETTING_KEYS.modelOverride));
  const botPaused = get(SETTING_KEYS.botPaused) === "1";

  const tempRaw = get(SETTING_KEYS.temperature);
  let temperature: number | undefined;
  if (tempRaw !== undefined) {
    const t = Number.parseFloat(tempRaw);
    if (!Number.isNaN(t)) temperature = clamp(t, 0, 1);
  }

  const budgetRaw = get(SETTING_KEYS.monthlyBudget);
  let monthlyBudgetUsd: number | undefined;
  if (budgetRaw !== undefined) {
    const b = Number.parseFloat(budgetRaw);
    if (!Number.isNaN(b) && b > 0) monthlyBudgetUsd = b;
  }

  return {
    identity,
    systemPrompt,
    bufferMs,
    maxChunks,
    interChunkDelayMs,
    modelOverride,
    botPaused,
    enabledToolNames,
    sensesCommercial,
    temperature,
    monthlyBudgetUsd,
    llm: await loadLlmOverrides(env),
  };
}
