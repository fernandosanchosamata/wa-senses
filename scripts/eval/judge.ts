import {
  JUDGE_MODEL,
  JUDGE_MODEL_STRONG,
  buildConversationJudgePrompt,
  parseJudgeVerdict,
  type JudgeVerdict,
} from "../eval-bot-live";

/**
 * Juez de redacción (opcional). Solo se usa en `eval:live` y solo evalúa
 * claridad/empatía: dinero, consentimiento y estado los deciden los asserts
 * deterministas.
 *
 * El modelo barato (Haiku) es el default del plan. Sonnet queda para la
 * revisión mensual o un cambio de prompt (`EVAL_JUDGE=strong`).
 */

export type JudgeMode = "haiku" | "strong" | "off";

export interface JudgeOutcome extends JudgeVerdict {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function judgeModeFromEnv(env: Record<string, string | undefined>): JudgeMode {
  const value = (env.EVAL_JUDGE ?? "haiku").toLowerCase();
  if (value === "off" || value === "none") return "off";
  if (value === "strong" || value === "sonnet") return "strong";
  return "haiku";
}

export function judgeModelId(mode: JudgeMode): string {
  return mode === "strong" ? JUDGE_MODEL_STRONG : JUDGE_MODEL;
}

export function judgeConfigured(mode: JudgeMode, env: Record<string, string | undefined>): boolean {
  return mode !== "off" && !!env.ANTHROPIC_API_KEY;
}

export async function judgeConversation(input: {
  id: string;
  title: string;
  rubric: string;
  replies: string[];
  mode: Exclude<JudgeMode, "off">;
}, env: Record<string, string | undefined> = process.env): Promise<JudgeOutcome> {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Falta ANTHROPIC_API_KEY para el juez");
  const modelId = judgeModelId(input.mode);

  const [{ createAnthropic }, { generateText }] = await Promise.all([
    import("@ai-sdk/anthropic"),
    import("ai"),
  ]);
  const anthropic = createAnthropic({
    apiKey,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,
    fetch: globalThis.fetch,
  });
  const result = await generateText({
    model: anthropic(modelId),
    prompt: buildConversationJudgePrompt(input),
    maxOutputTokens: 400,
    temperature: 0,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(30_000),
  });
  const verdict = parseJudgeVerdict(result.text);
  return {
    ...verdict,
    model: modelId,
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
  };
}
