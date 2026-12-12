import { generateText, streamText } from "ai";
import { formatLlmError, isLikelyRequestOrStreamFailure } from "./errorDetail";

// Unknown tools are treated as writes. Only these queries are safe to repeat.
const READ_ONLY_TOOLS = new Set(['searchKb', 'catalogQuery', 'getPaymentStatus']);
export const isReadOnlyTool = (name: string) => READ_ONLY_TOOLS.has(name);
const WRITE_UNCERTAIN = 'No pude completar la respuesta. Tu solicitud puede haberse registrado; confirma su estado con un asesor antes de repetirla.';
const READ_INCOMPLETE = 'No pude completar la consulta en este momento. Puedes pedirme que vuelva a consultar las opciones; esta consulta no registra una solicitud ni un pago.';

export interface LlmTurnArgs {
  model: any;
  system: any;
  messages: any[];
  tools: Record<string, any>;
  stopWhen: (args: { steps: any[] }) => boolean;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
  onToolStart?: (toolName: string, input: unknown) => void;
  secretValues?: string[];
  onAttempt?: (event: { phase: "stream" | "retry"; finishReason: string; steps: number }) => void;
  onDiagnostic?: (diagnostic:Record<string,unknown>)=>void;
}

export interface LlmTurnResult {
  incomplete?: boolean;
  text: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  toolCallCount: number;
  toolCallsMade: { toolName: string; input: unknown }[];
}

function callArgs(args: LlmTurnArgs) {
  return {
    model: args.model,
    system: args.system,
    messages: args.messages,
    tools: args.tools,
    stopWhen: args.stopWhen,
    abortSignal: args.abortSignal,
    maxRetries: 0,
    maxOutputTokens: args.maxOutputTokens ?? 2048,
    ...(args.temperature !== undefined ? { temperature: args.temperature } : {}),
  };
}

function fromUsage(usage: any) {
  return {
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
    cachedTokens: usage?.cachedInputTokens ?? 0,
  };
}

function fromSteps(steps: any[] | undefined) {
  const list = steps ?? [];
  return {
    toolCallCount: list.reduce((n, s) => n + (s.toolCalls?.length ?? 0), 0),
    toolCallsMade: list.flatMap((s) =>
      (s.toolCalls ?? []).map((tc: any) => ({
        toolName: tc.toolName as string,
        input: tc.input,
      })),
    ),
  };
}

async function streamTurn(args: LlmTurnArgs): Promise<LlmTurnResult> {
  const result = streamText({ ...callArgs(args), onError: ({ error }) => {
    args.onDiagnostic?.({stage:'stream_error',error:formatLlmError(error,args.secretValues).slice(0,1500)});
    console.warn("[runLlmTurn] stream error:", formatLlmError(error, args.secretValues));
  } });
  let text = "";
  for await (const chunk of result.textStream) {
    text += chunk;
  }
  const usage = await result.usage;
  const steps = await result.steps;
  args.onAttempt?.({ phase: "stream", finishReason: await result.finishReason, steps: steps.length });
  if(!text.trim())args.onDiagnostic?.({stage:'empty_stream',finishReason:await result.finishReason,tools:steps.flatMap(step=>step.toolCalls.map(call=>call.toolName))});
  if (!text.trim()) console.warn('[runLlmTurn] empty stream', {finishReason:await result.finishReason,steps:steps.map(step=>({finishReason:step.finishReason,tools:step.toolCalls.map(call=>call.toolName)}))});
  return { text, ...fromUsage(usage), ...fromSteps(steps) };
}

async function generateTurn(args: LlmTurnArgs): Promise<LlmTurnResult> {
  const result = await generateText(callArgs(args));
  args.onAttempt?.({ phase: "retry", finishReason: result.finishReason, steps: result.steps.length });
  if(!result.text?.trim())args.onDiagnostic?.({stage:'empty_retry',finishReason:result.finishReason});
  if (!result.text?.trim()) console.warn('[runLlmTurn] empty non-stream response', {finishReason:result.finishReason,steps:result.steps.map(step=>({finishReason:step.finishReason,tools:step.toolCalls.map(call=>call.toolName)}))});
  return {
    text: result.text ?? "",
    ...fromUsage(result.usage),
    ...fromSteps(result.steps),
  };
}

/**
 * streamText primero (todas las providers). Si OpenAI/Workers devuelve 400
 * o un stream vacío, un generateText no-SSE suele pasar — Telegram igual
 * espera el texto completo antes de mandar chunks.
 */
async function runTurn(args: LlmTurnArgs, hasStartedTools: () => boolean, hasStartedWrites: () => boolean): Promise<LlmTurnResult> {
  let streamed: LlmTurnResult | undefined;
  try {
    streamed = await streamTurn(args);
  } catch (e) {
    args.onAttempt?.({ phase: "stream", finishReason: "error", steps: 0 });
    if (hasStartedWrites() || args.abortSignal?.aborted) throw e;
    if (!isLikelyRequestOrStreamFailure(e)) throw e;
    console.warn("[runLlmTurn] streamText failed; retrying without SSE:", formatLlmError(e, args.secretValues));
  }
  if (streamed?.text.trim()) return streamed;
  // Never repeat tools that may already have changed data or notified someone.
  if (hasStartedWrites() || streamed?.toolCallsMade.some(call => !READ_ONLY_TOOLS.has(call.toolName))) {
    return { ...streamed!, text: WRITE_UNCERTAIN, incomplete:true };
  }
  console.warn("[runLlmTurn] no output generated; retrying without SSE");
  const readRecovery = hasStartedTools() || !!streamed?.toolCallCount;
  // A recovery of a query cannot escalate into a write or notification.
  const retryArgs = readRecovery ? { ...args, tools: Object.fromEntries(Object.entries(args.tools).filter(([name]) => READ_ONLY_TOOLS.has(name))) } : args;
  let generated: LlmTurnResult;
  try {
    generated = await generateTurn(retryArgs);
  } catch (error) {
    args.onAttempt?.({ phase: "retry", finishReason: "error", steps: 0 });
    if (!readRecovery) throw error;
    args.onDiagnostic?.({stage:'read_recovery_failed',error:formatLlmError(error,args.secretValues).slice(0,1500)});
    console.warn('[runLlmTurn] read recovery failed:', formatLlmError(error, args.secretValues));
    return { ...(streamed ?? { inputTokens: 0, outputTokens: 0, cachedTokens: 0, toolCallCount: 0, toolCallsMade: [] }), text: READ_INCOMPLETE, incomplete:true };
  }
  const combined = streamed ? { ...generated,
    inputTokens: streamed.inputTokens + generated.inputTokens,
    outputTokens: streamed.outputTokens + generated.outputTokens,
    cachedTokens: streamed.cachedTokens + generated.cachedTokens,
    toolCallCount: streamed.toolCallCount + generated.toolCallCount,
    toolCallsMade: [...streamed.toolCallsMade, ...generated.toolCallsMade],
  } : generated;
  if (generated.text.trim()) return combined;
  if (generated.toolCallCount || hasStartedTools()) {
    const writes = hasStartedWrites() || generated.toolCallsMade.some(call => !READ_ONLY_TOOLS.has(call.toolName));
    return { ...combined, text: writes ? WRITE_UNCERTAIN : READ_INCOMPLETE, incomplete:true };
  }
  throw new Error("No output generated: provider returned an empty reply");
}

/** One deadline covers streaming, tools and the non-SSE retry. */
export async function runLlmTurn(args: LlmTurnArgs): Promise<LlmTurnResult> {
  const controller = new AbortController();
  let toolsStarted = false;
  let writesStarted = false;
  const tools = Object.fromEntries(Object.entries(args.tools).map(([name, tool]) => [name,
    typeof tool.execute !== "function" ? tool : { ...tool, execute: (...params: any[]) => {
      controller.signal.throwIfAborted();
      toolsStarted = true;
      if (!READ_ONLY_TOOLS.has(name)) writesStarted = true;
      args.onToolStart?.(name, params[0]);
      return tool.execute(...params);
    } },
  ]));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error("LLM timeout: se agotó el tiempo máximo");
      controller.abort(error);
      reject(error);
    }, args.timeoutMs ?? 20_000);
  });
  try {
    return await Promise.race([runTurn({ ...args, tools, abortSignal: controller.signal }, () => toolsStarted, () => writesStarted), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
