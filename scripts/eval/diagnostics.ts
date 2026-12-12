import type { TurnResult } from "../../test/helpers/sensesScenario";

// Classify the delivered text, even when the model failed but a fixed reply replaced it.
export function emergencyReply(text: string) {
  if (text.includes("No pude completar la consulta en este momento.")) return "read_incomplete";
  if (text.includes("Tu solicitud puede haberse registrado")) return "write_uncertain";
  if (text.includes("Algo falló de mi lado, intenta de nuevo")) return "generation_failed";
  return null;
}

export function diagnostics(result: Pick<TurnResult, "interpretMs" | "generateMs" | "assistantToolCalls" | "attempts" | "reply" | "modelUsed" | "knowledgeCalled" | "knowledgeInjected">) {
  const tools: string[] = [];
  const events: { stage: string; error: string | null }[] = [];
  for (const call of result.assistantToolCalls) {
    if (!call || typeof call !== "object" || !("toolName" in call)) continue;
    const name = call.toolName;
    if (name !== "llmDiagnostic") {
      if (typeof name === "string" && /^[a-zA-Z_]{1,64}$/.test(name)) tools.push(name);
      continue;
    }
    // Do not export provider payloads, tool inputs, credentials or free-form error messages.
    const stage = "stage" in call ? String(call.stage) : "";
    const error = "error" in call ? String(call.error) : "";
    events.push({
      stage: ["attempt_failed", "empty_stream", "empty_retry", "stream_error", "read_recovery_failed"].includes(stage)
        ? stage : "unknown",
      error: !error ? null : /timeout|tiempo máximo/i.test(error) ? "timeout"
        : /^(?:HTTP\s+)?429\b|\bstatus=429\b|^rate limit/i.test(error) ? "rate_limit"
        : /missing a thought_signature/i.test(error) ? "thought_signature_missing"
        : /tool_calls/i.test(error) && /index/i.test(error) ? "invalid_tool_call"
        : "provider_error",
    });
  }
  return {
    interpretMs: result.interpretMs,
    generateMs: result.generateMs,
    model: result.modelUsed,
    tools,
    events,
    attempts: result.attempts,
    retries: result.attempts.filter(a => a.phase === "retry").length,
    emergency: emergencyReply(result.reply),
    knowledgeCalled: result.knowledgeCalled,
    knowledgeInjected: result.knowledgeInjected,
  };
}
