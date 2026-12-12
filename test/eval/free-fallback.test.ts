import { describe, expect, it } from "vitest";
import { EvalBudget } from "../../scripts/eval/budget";
import { budgetFetch } from "../../scripts/eval/budget-fetch";
import { judgeConfigured } from "../../scripts/eval/judge";
import { FREE_MODEL_MS, FREE_JUDGE_MS, freeBatchTimeout, kiloOnly, freeFallbackFetch, type FreeFallbackEvent } from "../../scripts/eval/free-fallback";

const routerUrl = "https://openrouter.ai/api/v1/chat/completions";
const request = {
  method: "POST",
  headers: { authorization: "Bearer router-secret" },
  body: JSON.stringify({ model: "liquid/lfm-3-1.7b:free", max_tokens: 200, messages: [] }),
};

describe("respaldo gratuito OpenRouter → Kilo", () => {
  it("reserva tiempo para dos etapas por turno y un juez por escenario", () => {
    expect(FREE_MODEL_MS).toBe(300_000);
    expect(FREE_JUDGE_MS).toBe(300_000);
    expect(freeBatchTimeout(1, 1)).toBe(930_000);
    expect(freeBatchTimeout(12, 1)).toBeGreaterThan(24 * FREE_MODEL_MS + FREE_JUDGE_MS);
    expect(freeBatchTimeout(29, 13)).toBeGreaterThan(58 * FREE_MODEL_MS + 13 * FREE_JUDGE_MS);
  });

  it("usa Kilo con credenciales propias tras un 429 y sin habilitar modelos pagos", async () => {
    const events: FreeFallbackEvent[] = [];
    const seen: Array<{ url: string; headers: Headers; body: any }> = [];
    const budget = new EvalBudget({ runId: "fallback" });
    const send: typeof fetch = async (url, init) => {
      seen.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
      return new Response("{}", { status: seen.length === 1 ? 429 : 200 });
    };
    const guarded = budgetFetch(budget, () => {}, send, true);
    const response = await freeFallbackFetch(guarded, "kilo-secret", events)(routerUrl, request);
    expect(response.status).toBe(200);
    expect(seen.map(item => item.url)).toEqual([routerUrl, "https://ai-gateway.kilo.ai/api/v1/chat/completions"]);
    expect(seen[1].headers.get("authorization")).toBe("Bearer kilo-secret");
    expect(seen[1].body.model).toBe("recursive/flint-v1.1:free");
    expect(seen[1].body.provider).toBeUndefined();
    expect(events).toEqual([{ primaryModel: "liquid/lfm-3-1.7b:free",
      fallbackModel: "recursive/flint-v1.1:free", reason: "HTTP 429", status: 200 }]);
    expect(budget.spentUsd).toBe(0);
  });

  it("no cambia de proveedor si la respuesta primaria es correcta o tiene error de configuración", async () => {
    for (const status of [200, 400]) {
      const events: FreeFallbackEvent[] = [];
      let calls = 0;
      const fetcher = freeFallbackFetch(async () => { calls++; return new Response("{}", { status }); }, "key", events);
      expect((await fetcher(routerUrl, request)).status).toBe(status);
      expect(calls).toBe(1);
      expect(events).toEqual([]);
    }
  });

  it.each([401, 402, 403, 408, 429, 503])("omite OpenRouter tras HTTP %i durante el lote", async status => {
    const seen: string[] = [];
    const send = freeFallbackFetch(async input => {
      seen.push(new URL(String(input)).hostname);
      return new Response("{}", { status: seen.length === 1 ? status : 200 });
    }, "key", []);
    for (let i = 0; i < 3; i++) expect((await send(routerUrl, request)).status).toBe(200);
    expect(seen).toEqual(["openrouter.ai", ...Array(3).fill("ai-gateway.kilo.ai")]);
  });

  it("usa únicamente Kilo sin clave primaria o por elección explícita", async () => {
    const env = { EVAL_FREE: "1", KILO_API_KEY: "test", LLM_PROVIDER: "openrouter" };
    expect(kiloOnly(env)).toBe(true);
    expect(judgeConfigured("free", env)).toBe(true);
    expect(kiloOnly({ ...env, OPENROUTER_API_KEY: "router" })).toBe(false);
    expect(kiloOnly({ ...env, OPENROUTER_API_KEY: "router", EVAL_KILO_ONLY: "1" })).toBe(true);
    const guarded = budgetFetch(new EvalBudget({runId: "kilo"}), () => {},
      async () => new Response("{}"), true, false, undefined, false, true);
    await expect(guarded(routerUrl, request)).rejects.toThrow("solo admite");
  });

  it("respeta la cancelación del turno sin enviar otra solicitud", async () => {
    const controller = new AbortController();
    const events: FreeFallbackEvent[] = [];
    const send = freeFallbackFetch(async () => {
      controller.abort();
      throw new TypeError("cancel");
    }, "key", events);
    await expect(send(routerUrl, { ...request, signal: controller.signal })).rejects.toThrow();
    expect(events).toHaveLength(0);
  });

  it("bloquea el uso directo de Kilo con un modelo no permitido", async () => {
    const guarded = budgetFetch(new EvalBudget({ runId: "free" }), () => {}, async () => new Response("{}"), true);
    await expect(guarded("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
      body: JSON.stringify({ model: "anthropic/claude-sonnet-4.5", max_tokens: 200 }),
    })).rejects.toThrow("bloqueó");
  });
});
