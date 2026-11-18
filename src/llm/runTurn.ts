import { generateText, streamText } from "ai";
import { formatLlmError, isLikelyRequestOrStreamFailure } from "./errorDetail";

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
}

export interface LlmTurnResult {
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
    console.warn("[runLlmTurn] stream error:", formatLlmError(error, args.secretValues));
  } });
  let text = "";
  for await (const chunk of result.textStream) {
    text += chunk;
  }
  const usage = await result.usage;
  const steps = await result.steps;
  return { text, ...fromUsage(usage), ...fromSteps(steps) };
}

async function generateTurn(args: LlmTurnArgs): Promise<LlmTurnResult> {
  const result = await generateText(callArgs(args));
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
async function runTurn(args: LlmTurnArgs, hasStartedTools: () => boolean): Promise<LlmTurnResult> {
  let streamed: LlmTurnResult | undefined;
  try {
    streamed = await streamTurn(args);
  } catch (e) {
    if (hasStartedTools() || args.abortSignal?.aborted) throw e;
    if (!isLikelyRequestOrStreamFailure(e)) throw e;
    console.warn("[runLlmTurn] streamText failed; retrying without SSE:", formatLlmError(e, args.secretValues));
  }
  if (streamed?.text.trim()) return streamed;
  // Never repeat tools that may already have changed data or notified someone.
  if (streamed && (streamed.toolCallCount || hasStartedTools())) {
    return { ...streamed, text: "No pude completar la respuesta. Tu solicitud puede haberse registrado; confirma su estado con un asesor antes de repetirla." };
  }
  console.warn("[runLlmTurn] no output generated; retrying without SSE");
  const generated = await generateTurn(args);
  if (generated.text.trim()) return generated;
  if (generated.toolCallCount || hasStartedTools()) {
    return { ...generated, text: "No pude completar la respuesta. Tu solicitud puede haberse registrado; confirma su estado con un asesor antes de repetirla." };
  }
  throw new Error("No output generated: provider returned an empty reply");
}

/** One deadline covers streaming, tools and the non-SSE retry. */
export async function runLlmTurn(args: LlmTurnArgs): Promise<LlmTurnResult> {
  const controller = new AbortController();
  let toolsStarted = false;
  const tools = Object.fromEntries(Object.entries(args.tools).map(([name, tool]) => [name,
    typeof tool.execute !== "function" ? tool : { ...tool, execute: (...params: any[]) => {
      controller.signal.throwIfAborted();
      toolsStarted = true;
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
    return await Promise.race([runTurn({ ...args, tools, abortSignal: controller.signal }, () => toolsStarted), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
