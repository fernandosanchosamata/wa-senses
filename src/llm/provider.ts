import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { Env } from "../env";
import type { Tier } from "../upgrade/modelSelector";
import { egressFetch, sanitizeHeaderValue } from "../http/egress";

/**
 * LLM provider abstraction.
 *
 * The bot's chat brain can run on Anthropic (default) or OpenAI. Model selection
 * is decoupled into TIERS ("fast" = cheap default, "smart" = upgrade); each
 * provider maps a tier to a concrete model id (env-overridable). Embeddings and
 * voice transcription stay on Cloudflare Workers AI regardless of this setting.
 */
export type LlmProvider = "anthropic" | "openai" | "xai" | "google" | "openrouter";
export const LLM_PROVIDERS: LlmProvider[] = ["anthropic", "openai", "google", "xai", "openrouter"];
export function isLlmProvider(value: string): value is LlmProvider {
  return LLM_PROVIDERS.includes(value as LlmProvider);
}

const ANTHROPIC_DEFAULTS: Record<Tier, string> = {
  fast: "claude-haiku-4-5-20251001",
  smart: "claude-sonnet-4-5-20250929",
};

const OPENAI_DEFAULTS: Record<Tier, string> = {
  fast: "gpt-4o-mini",
  smart: "gpt-4o",
};

const XAI_DEFAULTS: Record<Tier, string> = {
  fast: "grok-4-fast-non-reasoning",
  smart: "grok-4",
};

/**
 * Owner overrides from the dashboard (D1 `settings`): provider, BYO API key
 * and/or a concrete model id. Anything empty falls back to env behavior.
 * Load with `loadLlmOverrides()` (settings-loader) and pass to createModel.
 */
export interface LlmOverrides {
  provider?: string;
  apiKey?: string;
  apiKeys?: Partial<Record<LlmProvider, string>>;
  model?: string;
  fastModel?: string;
  smartModel?: string;
  fallbackProvider?: string;
  fallbackModel?: string;
  timeoutMs?: number;
}

/**
 * Decide which provider to use. Explicit LLM_PROVIDER wins; otherwise, if only
 * an OpenAI key is set, use OpenAI; default to Anthropic.
 */
export function resolveProvider(env: Env): LlmProvider {
  const explicit = (env.LLM_PROVIDER ?? "").trim().toLowerCase();
  if (explicit === "openai" && isLegacyGoogle(env)) return "google";
  if (explicit === "openai") return "openai";
  if (explicit === "anthropic") return "anthropic";
  // BUG FIX 2026-07-12: faltaba la rama xai — LLM_PROVIDER="xai" caía al
  // default (anthropic), dejando a Grok como mero fallback todo el tiempo.
  if (explicit === "xai") return "xai";
  if (explicit === "google" || explicit === "openrouter") return explicit;
  // Compatibility for installations not yet migrated; never use the OpenAI adapter for Google.
  if (env.GOOGLE_API_KEY && !env.ANTHROPIC_API_KEY) return "google";
  if (!env.ANTHROPIC_API_KEY && env.OPENAI_API_KEY) return "openai";
  return "anthropic";
}

/** Resolve the concrete model id for a provider + tier (env-overridable). */
export function modelIdFor(env: Env, provider: LlmProvider, tier: Tier): string {
  if (provider === "google") return (tier === "smart" ? env.GOOGLE_MODEL_SMART : env.GOOGLE_MODEL_FAST)?.trim() || "gemini-flash-lite-latest";
  if (provider === "openrouter") {
    const id = (tier === "smart" ? env.OPENROUTER_MODEL_SMART : env.OPENROUTER_MODEL_FAST)?.trim();
    if (!id) throw new Error("OpenRouter: configura un identificador de modelo en el panel");
    return id;
  }
  if (provider === "openai") {
    const smart = env.OPENAI_MODEL_SMART?.trim() || OPENAI_DEFAULTS.smart;
    const fast = env.OPENAI_MODEL_FAST?.trim() || OPENAI_DEFAULTS.fast;
    return tier === "smart" ? smart : fast;
  }
  if (provider === "xai") {
    return tier === "smart" ? XAI_DEFAULTS.smart : XAI_DEFAULTS.fast;
  }
  const smart = env.ANTHROPIC_MODEL_SMART?.trim() || ANTHROPIC_DEFAULTS.smart;
  const fast = env.ANTHROPIC_MODEL_FAST?.trim() || ANTHROPIC_DEFAULTS.fast;
  return tier === "smart" ? smart : fast;
}

export interface ResolvedModel {
  provider: LlmProvider;
  modelId: string;
  /** AI SDK LanguageModel instance, ready to pass to streamText/generateText. */
  model: any;
  /** Only Anthropic supports the ephemeral prompt-cache breakpoint we use. */
  supportsPromptCache: boolean;
}

/** env API key for a provider. */
function envKeyFor(env: Env, provider: LlmProvider): string | undefined {
  if (provider === "google") return env.GOOGLE_API_KEY || (isLegacyGoogle(env) ? env.OPENAI_API_KEY : undefined);
  if (provider === "openrouter") return env.OPENROUTER_API_KEY;
  if (provider === "openai") return env.OPENAI_API_KEY;
  if (provider === "xai") return env.XAI_API_KEY;
  return env.ANTHROPIC_API_KEY;
}

/** Used only server-side to redact credential values from diagnostics. */
export function llmCredentialValues(env: Env, overrides?: LlmOverrides): string[] {
  return [...LLM_PROVIDERS.map(provider => envKeyFor(env, provider)), overrides?.apiKey, ...Object.values(overrides?.apiKeys ?? {})].filter((value): value is string => !!value);
}

function cleanKey(raw: string | undefined): string {
  return sanitizeHeaderValue(raw ?? "");
}

function isLegacyGoogle(env: Env): boolean {
  try { return new URL(env.OPENAI_BASE_URL || "").hostname === "generativelanguage.googleapis.com"; }
  catch { return false; }
}

function baseURLFor(env: Env, provider: LlmProvider): string | undefined {
  const raw =
    provider === "google" ? env.GOOGLE_BASE_URL :
    provider === "openrouter" ? env.OPENROUTER_BASE_URL :
    provider === "openai"
      ? (isLegacyGoogle(env) ? undefined : env.OPENAI_BASE_URL)
      : provider === "xai"
        ? env.XAI_BASE_URL
        : env.ANTHROPIC_BASE_URL;
  const v = (raw ?? "").trim().replace(/\/+$/, "");
  return v || undefined;
}

function gatewayHeaders(env: Env): Record<string, string> | undefined {
  const token = cleanKey(env.CF_AIG_TOKEN);
  if (!token) return undefined;
  return { "cf-aig-authorization": `Bearer ${token}` };
}

function providerInit(env: Env, provider: LlmProvider, apiKey: string) {
  const baseURL = baseURLFor(env, provider);
  const headers = gatewayHeaders(env);
  return {
    apiKey,
    fetch: egressFetch as typeof fetch,
    ...(baseURL ? { baseURL } : {}),
    ...(headers ? { headers } : {}),
  };
}

/**
 * Build the AI SDK model for the given tier. Dashboard overrides (BYO key /
 * provider / concrete model) win over env. Si el dueño eligió un proveedor
 * para el que no hay NINGUNA llave (ni suya ni del sistema), caemos al default
 * del env — el bot nunca se queda mudo por una config incompleta.
 */
export function createModel(env: Env, tier: Tier, ov?: LlmOverrides): ResolvedModel {
  const ovModel = (ov?.model ?? "").trim();
  const ovProviderRaw = (ov?.provider ?? "").trim().toLowerCase();

  let provider: LlmProvider | null = isLlmProvider(ovProviderRaw) ? ovProviderRaw : null;
  // Modelo elegido sin proveedor explícito → dedúcelo del id.
  if (!provider && ovModel) {
    provider = /^gemini/i.test(ovModel) ? "google" : ovModel.includes("/") ? "openrouter" : /^grok/i.test(ovModel)
      ? "xai"
      : /^(gpt|o\d|gemini)/i.test(ovModel)
        ? "openai"
        : "anthropic";
  }
  if (!provider) provider = resolveProvider(env);
  if (provider === "openai" && /^gemini/i.test(ovModel)) provider = "google";

  const ovKey = cleanKey(ov?.apiKeys?.[provider]) || cleanKey(ov?.apiKey);
  let apiKey = ovKey || cleanKey(envKeyFor(env, provider));
  let useOvModel = ovModel;
  if (!apiKey) {
    throw new Error(`Falta configurar la API key de ${provider} en el panel o en el entorno`);
  }

  const modelId = useOvModel || (tier === "smart" ? ov?.smartModel : ov?.fastModel)?.trim() || modelIdFor(env, provider, tier);
  const knownProvider = /^gemini/i.test(modelId) ? "google" : /^claude/i.test(modelId) ? "anthropic" : /^grok/i.test(modelId) ? "xai" : /^(gpt-|o\d)/i.test(modelId) ? "openai" : null;
  if (provider !== "openrouter" && knownProvider && provider !== knownProvider) throw new Error("El modelo no corresponde al proveedor seleccionado");
  if (provider !== "google" && provider !== "openrouter" && /^gemini/i.test(modelId)) throw new Error("Selecciona Google para un modelo Gemini");
  if (provider === "google" && !/^gemini/i.test(modelId)) throw new Error("El modelo seleccionado no corresponde a Google Gemini");
  if (!apiKey) throw new Error(`Falta configurar el secreto del proveedor ${provider}`);
  if (provider === "google") {
    return { provider, modelId, model: createGoogleGenerativeAI(providerInit(env, provider, apiKey))(modelId), supportsPromptCache: false };
  }
  if (provider === "openrouter") {
    const router = createOpenRouter(providerInit(env, provider, apiKey));
    return { provider, modelId, model: router.chat(modelId), supportsPromptCache: false };
  }

  if (provider === "openai") {
    const openai = createOpenAI(providerInit(env, "openai", apiKey));
    // Chat Completions (`openai.chat`), NO la Responses API que es el default
    // de `openai(modelId)` desde AI SDK 5. Responses trata las function tools
    // como JSON Schema strict si `strict` se omite; nuestras tools (y las de
    // giros Gradia+ como coach: agendarCita/cancelarCita) usan muchos
    // `.optional()` / `.default()` y OpenAI responde 400 Bad Request → el bot
    // contesta "Algo falló de mi lado...". El mismo payload por Chat Completions
    // (lo que se prueba con curl) acepta parámetros opcionales.
    // `.chat` existe en @ai-sdk/openai v3 y v4; el fallback cubre mocks viejos.
    const model =
      typeof (openai as any).chat === "function"
        ? (openai as any).chat(modelId)
        : openai(modelId);
    return { provider, modelId, model, supportsPromptCache: false };
  }

  if (provider === "xai") {
    const xai = createXai(providerInit(env, "xai", apiKey));
    return { provider, modelId, model: xai(modelId), supportsPromptCache: false };
  }

  const anthropic = createAnthropic(providerInit(env, "anthropic", apiKey));
  return { provider, modelId, model: anthropic(modelId), supportsPromptCache: true };
}

/**
 * Plan B ante fallo del proveedor primario (rate limit, 5xx, red): el primer
 * proveedor DISTINTO al que falló que tenga API key en el env, con sus modelos
 * default del tier. null = no hay respaldo configurado.
 */
export function fallbackModel(
  env: Env,
  tier: Tier,
  failedProvider: LlmProvider,
  overrides?: LlmOverrides,
): ResolvedModel | null {
  if (overrides?.fallbackProvider === "none") return null;
  if (overrides?.fallbackProvider && isLlmProvider(overrides.fallbackProvider)) {
    if (!overrides.apiKeys?.[overrides.fallbackProvider]?.trim() && !envKeyFor(env, overrides.fallbackProvider)) return null;
    return createModel(env, tier, { provider: overrides.fallbackProvider, model: overrides.fallbackModel, apiKeys: overrides.apiKeys });
  }
  const order: LlmProvider[] = ["anthropic", "openai", "xai"];
  for (const p of order) {
    if (p === failedProvider) continue;
    if (!envKeyFor(env, p)) continue;
    return createModel(env, tier, { provider: p });
  }
  return null;
}
