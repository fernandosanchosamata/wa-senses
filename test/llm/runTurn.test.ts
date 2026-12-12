import { describe, it, expect, vi, beforeEach } from "vitest";

const streamTextMock = vi.fn();
const generateTextMock = vi.fn();

vi.mock("ai", () => ({
  streamText: (...args: unknown[]) => streamTextMock(...args),
  generateText: (...args: unknown[]) => generateTextMock(...args),
}));

import { runLlmTurn } from "../../src/llm/runTurn";

function streamOk(text: string) {
  async function* gen() {
    yield text;
  }
  return {
    textStream: gen(),
    usage: Promise.resolve({ inputTokens: 10, outputTokens: 4, cachedInputTokens: 0 }),
    steps: Promise.resolve([{ toolCalls: [] }]),
  };
}

const ARGS = {
  model: { id: "gpt-4o" },
  system: [{ role: "system" as const, content: "hola" }],
  messages: [{ role: "user" as const, content: "hola" }],
  tools: { searchKb: {} },
  stopWhen: ({ steps }: { steps: any[] }) => steps.length >= 6,
};

describe("runLlmTurn", () => {
  beforeEach(() => {
    streamTextMock.mockReset();
    generateTextMock.mockReset();
  });

  it.each(["acceptQuote", "handoffHuman", "sendNotification"])("no repite %s tras una escritura incierta", async name => {
    const execute = vi.fn();
    streamTextMock.mockImplementation(options => ({
      ...streamOk(""),
      textStream: (async function* () {
        await options.tools[name].execute({});
        yield "";
      })(),
    }));
    const result = await runLlmTurn({ ...ARGS, tools: { [name]: { execute } } });
    expect(result.incomplete).toBe(true);
    expect(result.text).toContain("Tu solicitud puede haberse registrado");
    expect(execute).toHaveBeenCalledOnce();
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("registra seis pasos agotados y recupera solo con herramientas de lectura", async () => {
    const onAttempt = vi.fn();
    const steps = Array.from({ length: 6 }, () => ({toolCalls: [{ toolName: "searchKb" }]}));
    streamTextMock.mockImplementation(options => {
      expect(options.stopWhen({ steps })).toBe(true);
      return { ...streamOk(""), steps: Promise.resolve(steps), finishReason: Promise.resolve("tool-calls") };
    });
    generateTextMock.mockResolvedValue({ text: "recuperada", steps: [], finishReason: "stop", usage: {} });
    const result = await runLlmTurn({ ...ARGS, onAttempt, tools: {searchKb: {}, acceptQuote: {}, handoffHuman: {}} });
    expect(Object.keys(generateTextMock.mock.calls[0][0].tools)).toEqual(["searchKb"]);
    expect(result.text).toBe("recuperada");
    expect(onAttempt.mock.calls.map(([event]) => event)).toEqual([
      {phase: "stream", steps: 6, finishReason: "tool-calls"},
      {phase: "retry", steps: 0, finishReason: "stop"},
    ]);
  });

  it("usa streamText cuando el stream produce texto", async () => {
    streamTextMock.mockImplementation(() => streamOk("buen día"));
    const r = await runLlmTurn(ARGS);
    expect(r.text).toBe("buen día");
    expect(generateTextMock).not.toHaveBeenCalled();
    expect(streamTextMock.mock.calls[0][0].tools).toEqual({ searchKb: {} });
    expect(streamTextMock.mock.calls[0][0].maxOutputTokens).toBe(2048);
  });

  it("si streamText da 400 / NoOutput, reintenta con generateText (sin SSE)", async () => {
    const streamErr = Object.assign(new Error("No output generated. Check the stream for errors."), {
      name: "AI_NoOutputGeneratedError",
      cause: Object.assign(new Error("Bad Request"), {
        name: "AI_APICallError",
        statusCode: 400,
        url: "https://api.openai.com/v1/responses",
        responseBody: '{"error":{"message":"Invalid schema"}}',
      }),
    });
    streamTextMock.mockImplementation(() => {
      throw streamErr;
    });
    generateTextMock.mockResolvedValue({
      text: "hola, ¿en qué te ayudo?",
      usage: { inputTokens: 20, outputTokens: 8, cachedInputTokens: 0 },
      steps: [{ toolCalls: [{ toolName: "searchKb", input: { query: "hola" } }] }],
    });

    const r = await runLlmTurn(ARGS);
    expect(r.text).toBe("hola, ¿en qué te ayudo?");
    expect(r.toolCallCount).toBe(1);
    expect(r.toolCallsMade).toEqual([{ toolName: "searchKb", input: { query: "hola" } }]);
    expect(generateTextMock).toHaveBeenCalledTimes(1);
    expect(generateTextMock.mock.calls[0][0].messages).toEqual(ARGS.messages);
    expect(generateTextMock.mock.calls[0][0].maxOutputTokens).toBe(2048);
  });

  it("preserves an explicit small test budget across the non-streaming retry", async () => {
    streamTextMock.mockImplementation(() => streamOk(""));
    generateTextMock.mockResolvedValue({ text: "2", usage: {}, steps: [] });
    await runLlmTurn({ ...ARGS, maxOutputTokens: 256 });
    expect(streamTextMock.mock.calls[0][0].maxOutputTokens).toBe(256);
    expect(generateTextMock.mock.calls[0][0].maxOutputTokens).toBe(256);
  });

  it("no usa generateText en un 429 — eso es failover de proveedor", async () => {
    streamTextMock.mockImplementation(() => {
      throw Object.assign(new Error("Too Many Requests"), { statusCode: 429 });
    });
    await expect(runLlmTurn(ARGS)).rejects.toThrow(/Too Many Requests/);
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("recovers a successful but empty stream without SSE", async () => {
    streamTextMock.mockImplementation(() => streamOk("   "));
    generateTextMock.mockResolvedValue({ text: "Hola", steps: [], usage: {} });
    expect((await runLlmTurn(ARGS)).text).toBe("Hola");
    expect(generateTextMock).toHaveBeenCalledOnce();
  });

  it("aborts a stalled stream at the configured deadline", async () => {
    streamTextMock.mockImplementation(() => ({ ...streamOk(""), textStream: (async function* () { await new Promise(() => {}); yield ""; })() }));
    await expect(runLlmTurn({ ...ARGS, timeoutMs: 10 })).rejects.toThrow("timeout");
    expect(streamTextMock.mock.calls[0][0].abortSignal.aborted).toBe(true);
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("never retries a tool that started before a stream failure", async () => {
    const execute = vi.fn(async () => ({ saved: true }));
    const onToolStart = vi.fn();
    streamTextMock.mockImplementation((options) => ({
      ...streamOk(""), textStream: (async function* () {
        await options.tools.save.execute({ id: 1 });
        throw new Error("No output generated");
        yield "";
      })(),
    }));
    await expect(runLlmTurn({ ...ARGS, tools: { save: { execute } }, onToolStart })).rejects.toThrow("No output generated");
    expect(execute).toHaveBeenCalledOnce();
    expect(onToolStart).toHaveBeenCalledWith("save", { id: 1 });
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it("rejects empty output from both paths so the agent can fail over", async () => {
    streamTextMock.mockImplementation(() => streamOk(""));
    generateTextMock.mockResolvedValue({ text: "", steps: [], usage: {} });
    await expect(runLlmTurn(ARGS)).rejects.toThrow("No output generated");
  });

  it("does not repeat side-effecting tools after an empty tool-only turn", async () => {
    streamTextMock.mockImplementation(() => ({
      ...streamOk(""),
      steps: Promise.resolve([{ toolCalls: [{ toolName: "handoffHuman", input: {} }] }]),
    }));
    const result = await runLlmTurn(ARGS);
    expect(result.text.trim()).not.toBe("");
    expect(result.toolCallsMade[0].toolName).toBe("handoffHuman");
    expect(generateTextMock).not.toHaveBeenCalled();
  });

  it('recovers an empty catalog turn without exposing write tools to the retry', async () => {
    const execute = vi.fn(async () => ({ matches: [{ name: 'Evaluación', priceMinor: 45000 }] }));
    streamTextMock.mockImplementation(options => ({ ...streamOk(''),
      textStream: (async function* () { await options.tools.catalogQuery.execute({query:'evaluación'}); yield ''; })(),
      steps: Promise.resolve([{toolCalls:[{toolName:'catalogQuery',input:{query:'evaluación'}}]}]),
    }));
    generateTextMock.mockImplementation(async options => {
      expect(options.tools.acceptQuote).toBeUndefined();
      const result = await options.tools.catalogQuery.execute({query:'evaluación'});
      return {text:result.matches[0].name,usage:{inputTokens:5},steps:[{toolCalls:[{toolName:'catalogQuery',input:{query:'evaluación'}}]}]};
    });
    const result = await runLlmTurn({...ARGS,tools:{catalogQuery:{execute},acceptQuote:{execute:vi.fn()}}});
    expect(result.text).toBe('Evaluación');
    expect(result.toolCallCount).toBe(2);
    expect(result.inputTokens).toBe(15);
    expect(generateTextMock).toHaveBeenCalledOnce();
  });

  it('does not claim a saved request when read recovery also returns no text', async () => {
    streamTextMock.mockImplementation(() => ({...streamOk(''),steps:Promise.resolve([{toolCalls:[{toolName:'catalogQuery',input:{query:'evaluación'}}]}])}));
    generateTextMock.mockResolvedValue({text:'',usage:{},steps:[{toolCalls:[{toolName:'catalogQuery',input:{}}]}]});
    const result=await runLlmTurn(ARGS);
    expect(result.text).toContain('no registra una solicitud ni un pago');
    expect(result.text).not.toContain('asesor');
  });

  it('recovers a stream error after a read-only tool executed', async () => {
    streamTextMock.mockImplementation(options => ({...streamOk(''),textStream:(async function*(){
      await options.tools.catalogQuery.execute({query:'evaluación'});
      throw new Error('No output generated');
      yield '';
    })()}));
    generateTextMock.mockResolvedValue({text:'Opciones disponibles',usage:{},steps:[]});
    expect((await runLlmTurn({...ARGS,tools:{catalogQuery:{execute:vi.fn(async()=>({matches:[]}))}}})).text).toBe('Opciones disponibles');
  });
});
