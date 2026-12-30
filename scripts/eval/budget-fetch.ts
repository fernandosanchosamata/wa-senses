import { costOfUsageConservative } from "../../src/pricing";
import type { EvalBudget } from "./budget";

const paidEndpoints = new Set([
  "https://api.anthropic.com/v1/messages",
  "https://api.openai.com/v1/chat/completions",
  "https://openrouter.ai/api/v1/chat/completions",
  "https://api.groq.com/openai/v1/chat/completions",
  "https://ai-gateway.kilo.ai/api/v1/chat/completions",
]);
const budgetedModels = new Set([
  "claude-haiku-4-5-20251001", "claude-sonnet-4-5-20250929", "claude-sonnet-4-6",
  "gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-5.4-mini",
  "openai/gpt-6-luna", "anthropic/claude-haiku-5.5",
  "openai/gpt-4.1-mini", "openai/gpt-5.4-mini",
  "anthropic/claude-haiku-4.5", "anthropic/claude-sonnet-4.5",
  "liquid/lfm-3-1.7b:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "openai/gpt-oss-120b",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "recursive/flint-v1.1:free",
]);

// Límites máximos por millón de tokens; OpenRouter filtra proveedores por
// estos valores. Se mantienen por encima de sus tarifas estándar.
const routerPrices: Record<string, { prompt: number; completion: number }> = {
  "openai/gpt-6-luna": { prompt: 0.1, completion: 0.5 },
  "anthropic/claude-haiku-5.5": { prompt: 0.1, completion: 0.5 },
  "openai/gpt-4.1-mini": { prompt: 0.5, completion: 2 },
  "openai/gpt-5.4-mini": { prompt: 1, completion: 6 },
  "anthropic/claude-haiku-4.5": { prompt: 1.25, completion: 6.25 },
  "anthropic/claude-sonnet-4.5": { prompt: 4, completion: 20 },
  "liquid/lfm-3-1.7b:free": { prompt: 0, completion: 0 },
  "nvidia/nemotron-3-ultra-550b-a55b:free": { prompt: 0, completion: 0 },
  "recursive/flint-v1.1:free": { prompt: 0, completion: 0 },
};

export function observedCost(model: string, usage: { input: number; output: number; cached: number }): number {
  if (model === "@cf/meta/llama-3.3-70b-instruct-fp8-fast") return (usage.input + 4 * usage.output) / 1_000_000;
  if (model === "openai/gpt-oss-120b") return (usage.input + 2 * usage.output) / 1_000_000;
  const rates = routerPrices[model];
  return rates
    ? (usage.input * rates.prompt + usage.output * rates.completion) / 1_000_000
    : costOfUsageConservative(model, usage);
}

/** Reserve before sending, including retries or calls that return no usage. */
export function budgetFetch(budget: EvalBudget, persist: () => void, send: typeof fetch, freeOnly = false, groqOnly = false, cloudflareAccountId?: string, openrouterOnlyBudget = false, directKilo = false): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return send(input, { ...init, redirect: "error" });
    }
    const cloudflareEndpoint = cloudflareAccountId && /^[a-f0-9]{32}$/i.test(cloudflareAccountId) &&
      url.origin + url.pathname === `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}/ai/v1/chat/completions`;
    if ((!paidEndpoints.has(url.origin + url.pathname) && !cloudflareEndpoint) || typeof init?.body !== "string") {
      throw new Error("Proveedor o formato sin presupuesto en eval:live");
    }
    const body = JSON.parse(init.body);
    if (cloudflareAccountId && (!cloudflareEndpoint || body.model !== "@cf/meta/llama-3.3-70b-instruct-fp8-fast")) {
      throw new Error("Eval Cloudflare bloqueó una solicitud a otro modelo o proveedor");
    }
    if (groqOnly && url.hostname !== "api.groq.com") {
      throw new Error("Eval Groq bloqueó una solicitud a otro proveedor");
    }
    if ((url.hostname === "api.groq.com") !== (body.model === "openai/gpt-oss-120b")) {
      throw new Error("Modelo o proveedor de juez Groq no autorizado");
    }
    if (directKilo && url.hostname !== "ai-gateway.kilo.ai") {
      throw new Error("El modo Kilo solo admite solicitudes a Kilo");
    }
    if (freeOnly && !(
      (url.hostname === "openrouter.ai" &&
        ["liquid/lfm-3-1.7b:free", "nvidia/nemotron-3-ultra-550b-a55b:free"].includes(body.model)) ||
      (url.hostname === "ai-gateway.kilo.ai" && body.model === "recursive/flint-v1.1:free")
    )) {
      throw new Error("Eval gratuito bloqueó una solicitud a otro modelo");
    }
    if (url.hostname === "ai-gateway.kilo.ai" && (!freeOnly || body.models || body.plugins || body.route ||
        body.provider || body.transforms || body.tools?.some((tool: { type?: string }) => tool.type !== "function"))) {
      throw new Error("Solicitud de Kilo no permitida para eval gratuito");
    }
    const output = body.max_completion_tokens ?? body.max_tokens;
    if (!budgetedModels.has(body.model) || !Number.isSafeInteger(output) || output <= 0 ||
        (body.n !== undefined && body.n !== 1) || body.service_tier === "priority") {
      throw new Error("Solicitud de eval sin límite de salida verificable");
    }
    if (cloudflareEndpoint && Array.isArray(body.messages)) {
      for (const message of body.messages) {
        if (!Array.isArray(message.content)) continue;
        if (message.content.some((part: { type?: string; text?: unknown }) =>
          part.type !== "text" || typeof part.text !== "string")) {
          throw new Error("Workers AI eval solo admite mensajes de texto");
        }
        message.content = message.content.map((part: { text: string }) => part.text).join("");
      }
    }
    // Synthetic text and function schemas only. Count a token per UTF-8 byte
    // plus room for provider framing, and assume no cache discount.
    const openrouter = url.hostname === "openrouter.ai";
    const anthropic = url.hostname === "api.anthropic.com" || (openrouter && body.model.startsWith("anthropic/"));
    // A cache write can be more expensive than a regular input token.
    if (openrouter) {
      // Reject billable extras and disable preset/fallback model selection.
      if (body.models || body.plugins || body.transforms || body.route || body.tools?.some(
        (tool: { type?: string }) => tool.type !== "function",
      )) throw new Error("Solicitud de OpenRouter con funciones no presupuestadas");
      const rates = routerPrices[body.model];
      if (!rates) throw new Error("Modelo de OpenRouter sin tarifa presupuestada");
      body.provider = { max_price: { ...rates, request: 0 } };
    }
    const requestBody = openrouter || cloudflareEndpoint ? JSON.stringify(body) : init.body;
    // Luna cache writes cost 1.25 times the standard input rate.
    const inputMargin = anthropic ? 3 : body.model === "openai/gpt-6-luna" ? 1.25 : 1;
    const inputTokens = Math.ceil((Buffer.byteLength(requestBody, "utf8") + 2048) * inputMargin);
    const rates = routerPrices[body.model];
    const cost = url.hostname === "ai-gateway.kilo.ai" ? 0 : cloudflareEndpoint
      ? (inputTokens + 4 * output) / 1_000_000
      : url.hostname === "api.groq.com"
      ? (inputTokens + 2 * output) / 1_000_000
      : openrouter
      ? (inputTokens * rates.prompt + output * rates.completion) / 1_000_000
      : costOfUsageConservative(body.model, { input: inputTokens, output, cached: 0 }) *
        (body.model === "claude-haiku-4-5-20251001" ? 1.25 : 1);
    if (!openrouterOnlyBudget || openrouter) {
      if (!budget.canSpend(cost)) throw new Error("Presupuesto de eval agotado");
      budget.addCost(cost);
      persist();
    }
    return send(input, { ...init, body: requestBody, redirect: "error" });
  };
}
