import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateObject, generateText, streamText, tool, stepCountIs } from "ai";
import { z } from "zod";
import { geminiModel, GEMINI_BASE, GEMINI_BOT, GEMINI_JUDGE, geminiFetch, requireFreeProject, type GeminiUsage } from "../../scripts/eval/gemini";
import { judgeConversation } from "../../scripts/eval/judge";

const ledger = () => join(mkdtempSync(join(tmpdir(), "senses-gemini-")), "quota.json");
const url = GEMINI_BASE + "/models/" + GEMINI_BOT + ":generateContent";
const judgeUrl = GEMINI_BASE + "/models/" + GEMINI_JUDGE + ":generateContent";
const request = (extra = {}) => ({ method: "POST", body: JSON.stringify({
  contents: [], generationConfig: {maxOutputTokens:800}, ...extra,
}) });
afterEach(() => { vi.unstubAllGlobals(); });

it("requiere clave y confirmación de proyecto gratuito", () => {
  expect(() => requireFreeProject({})).toThrow("GEMINI_API_KEY");
  expect(() => requireFreeProject({ GEMINI_API_KEY: "key" })).toThrow("Free Tier");
  requireFreeProject({ GEMINI_API_KEY: "key", GEMINI_FREE_TIER_CONFIRMED: "1" });
});

it("rechaza proveedores, modelos y extras no autorizados antes de enviar", async () => {
  const send = vi.fn();
  const guarded = geminiFetch(send, ledger(), {requests:{}});
  await expect(guarded("https://api.openai.com/v1/chat/completions", request())).rejects.toThrow();
  await expect(guarded(url.replace(GEMINI_BOT, "gemini-pro"), request())).rejects.toThrow();
  await expect(guarded(url, request({generationConfig:{maxOutputTokens:8000}}))).rejects.toThrow();
  for (const extra of [{model:"gemini-pro"}, {tools:[{type:"google_search"}]}, {n:2}, {max_tokens:8000}]) {
    await expect(guarded(url, request(extra))).rejects.toThrow();
  }
  expect(send).not.toHaveBeenCalled();
});

it("detiene el lote al recibir 429 sin reintentar con otro proveedor", async () => {
  const usage: GeminiUsage = {requests:{}};
  const send = vi.fn(async () => new Response("{}", {status:429}));
  const guarded = geminiFetch(send, ledger(), usage);
  await guarded(url, request());
  await expect(guarded(judgeUrl, request())).rejects.toThrow("429");
  expect(send).toHaveBeenCalledOnce();
  expect(usage.stopped).toContain("429");
});

it("aplica la cuota por modelo entre ejecuciones", async () => {
  const file = ledger();
  const at = Date.parse("2026-12-12T16:00:00Z");
  vi.spyOn(Date, "now").mockReturnValue(at);
  try {
    writeFileSync(file, JSON.stringify(Array(500).fill({at: at - 90000, model:GEMINI_BOT, bytes:20})));
    const send = vi.fn(async () => new Response("{}"));
    const guarded = geminiFetch(send, file, {requests:{}});
    await guarded(judgeUrl, request());
    await expect(guarded(url, request())).rejects.toThrow("diaria");
    expect(send).toHaveBeenCalledOnce();
  } finally { vi.restoreAllMocks(); }
});

it("respeta límites de peticiones y tamaño en el último minuto sin ignorar cancelaciones", async () => {
  for (const [calls, bytes] of [[15, 1], [1, 249000]]) {
    const file = ledger();
    writeFileSync(file, JSON.stringify(Array(calls).fill({at: Date.now(), model:GEMINI_BOT, bytes})));
    const send = vi.fn();
    const controller = new AbortController();
    const pending = geminiFetch(send, file, {requests:{}})(url, {...request(), signal:controller.signal});
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  }
});

it.each(["stream", "generate"])("Gemini nativo conserva la firma al continuar con herramientas (%s)", async mode => {
  const usage: GeminiUsage = {requests:{}};
  const file = ledger();
  const bodies: any[] = [];
  const guarded = geminiFetch(async (input, init) => {
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-secret");
    const part = bodies.length === 2
      ? { functionCall:{name:"searchKb", args:{query:"horario"}}, thoughtSignature:"c2lnbmVk" }
      : { text: bodies.length === 3 ? "ok" : '{"passed":true,"reason":"ok"}' };
    const response = { candidates:[{index:0, content:{role:"model", parts:[part]}, finishReason:"STOP"}] };
    if (String(input).includes("streamGenerateContent")) {
      return new Response("data: " + JSON.stringify(response) + "\n\n", {headers:{"content-type":"text/event-stream"}});
    }
    return Response.json(response);
  }, file, usage);
  vi.stubGlobal("fetch", guarded);
  const model = geminiModel("test-secret", GEMINI_BOT);
  const args = {model, maxRetries:0, maxOutputTokens:100, prompt:"test-prompt"};
  await generateObject({...args, schema:z.object({passed:z.boolean()})});
  const execute = vi.fn(async () => "test");
  const options = {...args, stopWhen:stepCountIs(2), tools: {
    searchKb: tool({inputSchema:z.object({query:z.string()}), execute}),
  }};
  const result = mode === "stream" ? streamText(options) : await generateText(options);
  expect(await result.text).toBe("ok");
  expect(execute).toHaveBeenCalledOnce();
  expect(bodies[2].contents.find((c: any) => c.role === "model").parts[0].thoughtSignature).toBe("c2lnbmVk");
  const verdict = await judgeConversation({mode:"gemini",id:"test",title:"test",rubric:"test",replies:["ok"]},
    {GEMINI_API_KEY:"test-secret", EVAL_GEMINI:"1", GEMINI_FREE_TIER_CONFIRMED:"1"});
  expect(verdict.passed).toBe(true);
  expect(usage.requests).toEqual({[GEMINI_BOT]:3,[GEMINI_JUDGE]:1});
  expect(readFileSync(file,"utf8")).not.toMatch(/test-secret|test-prompt|c2lnbmVk/);
});
