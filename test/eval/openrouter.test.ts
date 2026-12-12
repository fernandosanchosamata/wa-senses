import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { EvalBudget } from "../../scripts/eval/budget";
import { budgetFetch } from "../../scripts/eval/budget-fetch";
import { judgeConfigured, judgeConversation, judgeModelId } from "../../scripts/eval/judge";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

describe("evaluación mediante OpenRouter", () => {
  it("el SDK y el juez pasan por la reserva antes de enviar", async () => {
    const requests: any[] = [];
    const budget = new EvalBudget({ runId: "router-test" });
    const persist = vi.fn();
    const send: typeof fetch = async (_url, init) => {
      expect(persist).toHaveBeenCalledTimes(requests.length + 1);
      requests.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({
        id: "test", object: "chat.completion", created: 1,
        model: requests.at(-1).model,
        choices: [{ index: 0, message: { role: "assistant", content: '{"passed":true,"reason":"correcto"}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }), { headers: { "content-type": "application/json" } });
    };
    globalThis.fetch = budgetFetch(budget, persist, send);
    const router = createOpenRouter({ apiKey: "test", fetch: globalThis.fetch });
    await generateText({ model: router.chat("openai/gpt-4.1-mini"), prompt: "prueba", maxOutputTokens: 20 });
    expect(judgeConfigured("haiku", { LLM_PROVIDER: "openrouter", OPENROUTER_API_KEY: "test" })).toBe(true);
    const verdict = await judgeConversation({ id: "x", title: "x", rubric: "claridad", replies: ["bien"], mode: "haiku" },
      { LLM_PROVIDER: "openrouter", OPENROUTER_API_KEY: "test" });
    expect(verdict.passed).toBe(true);
    expect(requests.map(request => request.model)).toEqual([
      "openai/gpt-4.1-mini", judgeModelId("haiku", "openrouter"),
    ]);
    expect(requests.every(request => request.provider.max_price.request === 0)).toBe(true);
  });

  it("permite usar Groq como juez y aplica la reserva", async () => {
    const budget = new EvalBudget({ runId: "groq-test" });
    const persist = vi.fn();
    const send: typeof fetch = async (url, init) => {
      expect(String(url)).toBe("https://api.groq.com/openai/v1/chat/completions");
      expect(JSON.parse(String(init?.body)).model).toBe("openai/gpt-oss-120b");
      expect(persist).toHaveBeenCalledOnce();
      return new Response(JSON.stringify({
        id: "test", object: "chat.completion", created: 1, model: "openai/gpt-oss-120b",
        choices: [{ index: 0, message: { role: "assistant", content: '{"passed":true,"reason":"correcto"}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }), { headers: { "content-type": "application/json" } });
    };
    globalThis.fetch = budgetFetch(budget, persist, send);
    const verdict = await judgeConversation({ id: "x", title: "x", rubric: "claridad", replies: ["bien"], mode: "groq" },
      { LLM_PROVIDER: "openrouter", GROQ_API_KEY: "test" });
    expect(verdict.passed).toBe(true);
    expect(budget.spentUsd).toBeGreaterThan(0);
  });

  it("usa la cuenta Cloudflare seleccionada para el juez", async () => {
    const account = "a".repeat(32);
    const budget = new EvalBudget({ runId: "cf-test" });
    globalThis.fetch = budgetFetch(budget, () => {}, async (url, init) => {
      expect(String(url)).toBe(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`);
      expect(JSON.parse(String(init?.body)).model).toBe("@cf/meta/llama-3.3-70b-instruct-fp8-fast");
      return new Response(JSON.stringify({
        id: "test", object: "chat.completion", created: 1, model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        choices: [{ index: 0, message: { role: "assistant", content: '{"passed":true,"reason":"correcto"}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
      }), { headers: { "content-type": "application/json" } });
    }, false, false, account);
    const verdict = await judgeConversation({ id: "x", title: "x", rubric: "claridad", replies: ["bien"], mode: "cloudflare" },
      { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: "test" });
    expect(verdict.passed).toBe(true);
    expect(budget.spentUsd).toBeGreaterThan(0);
  });
});
