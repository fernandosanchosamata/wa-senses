import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
export const GEMINI_BOT = "gemini-3.1-flash-lite";
export const GEMINI_JUDGE = "gemini-3.5-flash-lite";

export function geminiModel(apiKey: string, id: typeof GEMINI_BOT | typeof GEMINI_JUDGE) {
  // Resolve fetch at call time: Vitest loads the adapter before the runner installs the quota guard.
  return createGoogleGenerativeAI({
    apiKey, baseURL: GEMINI_BASE, fetch: (...args) => globalThis.fetch(...args),
  })(id);
}

export function requireFreeProject(env: Record<string, string | undefined>) {
  if (!env.GEMINI_API_KEY?.trim()) throw new Error("Falta GEMINI_API_KEY.");
  if (env.GEMINI_FREE_TIER_CONFIRMED !== "1") {
    throw new Error("Confirma en AI Studio que el proyecto de la clave es Free Tier antes de ejecutar.");
  }
}

type Reservation = { model: string; at: number; bytes: number };
export type GeminiUsage = { requests: Record<string, number>; stopped?: string };
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });

// The runner holds live.lock. This ledger covers this worktree only, never other clients.
export function geminiFetch(send: typeof fetch, ledger: string, usage: GeminiUsage): typeof fetch {
  let entries: Reservation[] = existsSync(ledger) ? JSON.parse(readFileSync(ledger, "utf8")) : [];
  if (!Array.isArray(entries) || entries.some(e => !e || !Number.isSafeInteger(e.at) ||
    !Number.isSafeInteger(e.bytes) || e.bytes < 1 || ![GEMINI_BOT, GEMINI_JUDGE].includes(e.model))) {
    throw new Error("Registro de cuota Gemini inválido");
  }
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return send(input, { ...init, redirect: "error" });
    }
    if (usage.stopped) throw new Error(usage.stopped);
    const model = [GEMINI_BOT, GEMINI_JUDGE].find(id =>
      url.href === GEMINI_BASE + "/models/" + id + ":generateContent" ||
      url.href === GEMINI_BASE + "/models/" + id + ":streamGenerateContent?alt=sse");
    if (!model || init?.method !== "POST" || typeof init.body !== "string") {
      throw new Error("Destino bloqueado en eval:gemini");
    }
    const body = JSON.parse(init.body);
    const allowed = ["contents", "systemInstruction", "generationConfig", "tools", "toolConfig", "safetySettings"];
    if (!Array.isArray(body.contents) || Object.keys(body).some(k => !allowed.includes(k)) ||
        (body.tools && (!Array.isArray(body.tools) || body.tools.some((t: Record<string, unknown>) =>
          !Array.isArray(t.functionDeclarations) || Object.keys(t).length !== 1))) ||
        (body.generationConfig?.candidateCount ?? 1) !== 1 || body.generationConfig?.responseModalities) {
      throw new Error("Modelo o parámetros no permitidos en eval:gemini");
    }
    const max = body.generationConfig?.maxOutputTokens;
    if (!Number.isSafeInteger(max) || max < 1 || max > 4096) throw new Error("Límite de salida Gemini inválido");
    // Use an upper estimate for input text, plus framing headroom.
    const bytes = Buffer.byteLength(init.body) + 4096;
    if (bytes > 250000) throw new Error("Entrada demasiado grande para la cuota de Gemini");
    for (;;) {
      init.signal?.throwIfAborted();
      const at = Date.now();
      const today = day.format(at);
      entries = entries.filter(e => at - e.at < 60000 || day.format(e.at) === today);
      const same = entries.filter(e => e.model === model);
      if (same.filter(e => day.format(e.at) === today).length >= 500) {
        usage.stopped = "Cuota diaria local de Gemini agotada";
        throw new Error(usage.stopped);
      }
      const recent = same.filter(e => at - e.at < 60000);
      if (recent.length < 15 && recent.reduce((n, e) => n + e.bytes, bytes) <= 250000) {
        entries.push({ model, at, bytes });
        writeFileSync(ledger + ".tmp", JSON.stringify(entries));
        renameSync(ledger + ".tmp", ledger);
        usage.requests[model] = (usage.requests[model] ?? 0) + 1;
        break;
      }
      await sleep(Math.max(1, recent[0].at + 60050 - at), undefined, { signal: init.signal ?? undefined });
    }
    const response = await send(input, { ...init, redirect: "error" });
    if ([401, 402, 403, 404, 429].includes(response.status)) usage.stopped = "Gemini HTTP " + response.status;
    return response;
  };
}
