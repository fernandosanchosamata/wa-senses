import { costOfUsageConservative } from "../../src/pricing";
import type { EvalBudget } from "./budget";

const paidEndpoints = new Set([
  "https://api.anthropic.com/v1/messages",
  "https://api.openai.com/v1/chat/completions",
]);
const budgetedModels = new Set([
  "claude-haiku-4-5-20251001", "claude-sonnet-4-5-20250929", "claude-sonnet-4-6",
  "gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-5.4-mini",
]);

/** Reserve before sending, including retries or calls that return no usage. */
export function budgetFetch(budget: EvalBudget, persist: () => void, send: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return send(input, { ...init, redirect: "error" });
    }
    if (!paidEndpoints.has(url.origin + url.pathname) || typeof init?.body !== "string") {
      throw new Error("Proveedor o formato sin presupuesto en eval:live");
    }
    const body = JSON.parse(init.body);
    const output = body.max_completion_tokens ?? body.max_tokens;
    if (!budgetedModels.has(body.model) || !Number.isSafeInteger(output) || output <= 0 ||
        (body.n !== undefined && body.n !== 1) || body.service_tier === "priority") {
      throw new Error("Solicitud de eval sin límite de salida verificable");
    }
    // Synthetic text and function schemas only. Count a token per UTF-8 byte
    // plus room for provider framing, and assume no cache discount.
    const anthropic = url.hostname === "api.anthropic.com";
    // A cache write can be more expensive than a regular input token.
    const cost = costOfUsageConservative(body.model, {
      input: (Buffer.byteLength(init.body, "utf8") + 2048) * (anthropic ? 3 : 1),
      output,
      cached: 0,
    }) * (body.model === "claude-haiku-4-5-20251001" ? 1.25 : 1);
    if (!budget.canSpend(cost)) throw new Error("Presupuesto de eval agotado");
    budget.addCost(cost);
    persist();
    return send(input, { ...init, redirect: "error" });
  };
}
