import { z } from "zod";
import { geminiModel, GEMINI_JUDGE, requireFreeProject } from "./gemini";
import { FREE_JUDGE_MS, FALLBACK_MODEL, KILO_BASE, kiloOnly } from "./free-fallback";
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

export type JudgeMode = "haiku-5.5" | "gemini" | "haiku" | "strong" | "free" | "groq" | "cloudflare" | "off";

export interface JudgeOutcome extends JudgeVerdict {
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export function judgeModeFromEnv(env: Record<string, string | undefined>): JudgeMode {
  const value = (env.EVAL_JUDGE ?? "haiku").toLowerCase();
  if (value === "haiku-5.5") return "haiku-5.5";
  if (value === "off" || value === "none") return "off";
  if (value === "gemini") return "gemini";
  if (value === "free") return "free";
  if (value === "groq") return "groq";
  if (value === "cloudflare") return "cloudflare";
  if (value === "strong" || value === "sonnet") return "strong";
  return "haiku";
}

export function judgeModelId(mode: JudgeMode, provider = "anthropic"): string {
  if (mode === "haiku-5.5") {
    if (provider !== "openrouter") throw new Error("Haiku 5.5 requiere OpenRouter en este evaluador");
    return "anthropic/claude-haiku-5.5";
  }
  if (mode === "gemini") return GEMINI_JUDGE;
  if (mode === "free") return "nvidia/nemotron-3-ultra-550b-a55b:free";
  if (mode === "groq") return "openai/gpt-oss-120b";
  if (mode === "cloudflare") return "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  if (provider === "openrouter") {
    return mode === "strong" ? "anthropic/claude-sonnet-4.5" : "anthropic/claude-haiku-4.5";
  }
  return mode === "strong" ? JUDGE_MODEL_STRONG : JUDGE_MODEL;
}

export function judgeConfigured(mode: JudgeMode, env: Record<string, string | undefined>): boolean {
  if (mode === "gemini") return env.EVAL_GEMINI === "1" && !!env.GEMINI_API_KEY?.trim();
  if (mode === "free" && kiloOnly(env)) return !!env.KILO_API_KEY?.trim();
  if (mode === "groq") return !!env.GROQ_API_KEY;
  if (mode === "cloudflare") return !!env.CLOUDFLARE_API_TOKEN && !!env.CLOUDFLARE_ACCOUNT_ID;
  return mode !== "off" && !!(env.LLM_PROVIDER === "openrouter" ? env.OPENROUTER_API_KEY : env.ANTHROPIC_API_KEY);
}

export async function judgeConversation(input: {
  id: string;
  title: string;
  rubric: string;
  replies: string[];
  userMessages?: string[];
  evidence?: (import("./knowledge").JudgeEvidence | undefined)[];
  mode: Exclude<JudgeMode, "off">;
}, env: Record<string, string | undefined> = process.env): Promise<JudgeOutcome> {
  const useOpenRouter = env.LLM_PROVIDER === "openrouter";
  const useGroq = input.mode === "groq";
  const useCloudflare = input.mode === "cloudflare";
  const directKilo = input.mode === "free" && kiloOnly(env);
  const google = input.mode === "gemini";
  if (google) requireFreeProject(env);
  const apiKey = google ? env.GEMINI_API_KEY?.trim() : directKilo ? env.KILO_API_KEY?.trim() : useCloudflare ? env.CLOUDFLARE_API_TOKEN : useGroq ? env.GROQ_API_KEY : useOpenRouter ? env.OPENROUTER_API_KEY : env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Falta la clave del proveedor del juez");
  const modelId = directKilo ? FALLBACK_MODEL : judgeModelId(input.mode, useOpenRouter ? "openrouter" : "anthropic");
  const { generateText, Output } = await import("ai");
  const model = google ? geminiModel(apiKey, GEMINI_JUDGE) : directKilo
    ? (await import("@ai-sdk/openai")).createOpenAI({ apiKey, baseURL: KILO_BASE, fetch: globalThis.fetch }).chat(modelId)
    : useCloudflare
    ? (await import("@ai-sdk/openai")).createOpenAI({
        apiKey, baseURL: `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
        fetch: globalThis.fetch,
      }).chat(modelId)
    : useGroq
    ? (await import("@ai-sdk/openai")).createOpenAI({
        apiKey, baseURL: "https://api.groq.com/openai/v1", fetch: globalThis.fetch,
      }).chat(modelId)
    : useOpenRouter
    ? (await import("@openrouter/ai-sdk-provider")).createOpenRouter({ apiKey, fetch: globalThis.fetch }).chat(modelId)
    : (await import("@ai-sdk/anthropic")).createAnthropic({
        apiKey, baseURL: env.ANTHROPIC_BASE_URL || undefined, fetch: globalThis.fetch,
      })(modelId);
  const result = await generateText({
    model,
    prompt: buildConversationJudgePrompt(input),
    ...(input.mode === "haiku-5.5" ? { output: Output.object({
      schema: z.object({ passed: z.boolean(), reason: z.string().min(1) }),
    }) } : {}),
    maxOutputTokens: input.mode === "haiku-5.5" ? 4096 : google ? 2048 : input.mode === "free" || useGroq ? 1500 : 400,
    temperature: 0,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(google || input.mode === "haiku-5.5" ? 90_000 : input.mode === "free" ? FREE_JUDGE_MS : 30_000),
  });
  const verdict = input.mode === "haiku-5.5" ? result.output : parseJudgeVerdict(result.text);
  return {
    ...verdict,
    model: modelId,
    inputTokens: result.usage.inputTokens ?? 0,
    outputTokens: result.usage.outputTokens ?? 0,
  };
}
