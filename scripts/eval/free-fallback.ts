export interface FreeFallbackEvent {
  primaryModel: string;
  fallbackModel: string;
  reason: string;
  status: number | null;
}

export function kiloOnly(env: Record<string, string | undefined>) {
  return env.EVAL_FREE === "1" && (env.EVAL_KILO_ONLY === "1" || !env.OPENROUTER_API_KEY?.trim());
}

export const FREE_MODEL_MS = 300_000;
export const FREE_JUDGE_MS = 300_000;

export function freeBatchTimeout(turns: number, scenarios: number) {
  // Interpreter and generator per turn, judge per scenario, plus local D1 startup.
  return Math.max(900_000, 2 * turns * FREE_MODEL_MS + scenarios * (FREE_JUDGE_MS + 30_000));
}

export const FALLBACK_MODEL = "recursive/flint-v1.1:free";
export const KILO_BASE = "https://ai-gateway.kilo.ai/api/v1";
const KILO_URL = KILO_BASE + "/chat/completions";

/** Retry only failures received before an OpenRouter response starts streaming. */
export function freeFallbackFetch(
  send: typeof fetch,
  apiKey: string,
  events: FreeFallbackEvent[],
): typeof fetch {
  let unavailable: string | undefined;
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== "https://openrouter.ai" || url.pathname !== "/api/v1/chat/completions") {
      return send(input, init);
    }
    if (typeof init?.body !== "string") throw new Error("Solicitud gratuita sin cuerpo verificable");
    const body = JSON.parse(init.body);
    let reason = unavailable;
    if (!reason) {
      // Bound the wait for headers only. Never replay a started stream.
      const deadline = new AbortController();
      const timer = setTimeout(() => deadline.abort(), 5000);
      const signal = init.signal ? AbortSignal.any([init.signal, deadline.signal]) : deadline.signal;
      try {
        const response = await send(input, { ...init, signal });
        if (![401, 402, 403, 408, 429].includes(response.status) && response.status < 500) return response;
        reason = "HTTP " + response.status;
        await response.body?.cancel().catch(() => {});
      } catch (error) {
        if (init.signal?.aborted || (!deadline.signal.aborted && !(error instanceof TypeError))) throw error;
        reason = deadline.signal.aborted ? "tiempo de espera" : "error de conexión";
      } finally {
        clearTimeout(timer);
      }
      unavailable = "OpenRouter omitido tras " + reason;
    }
    init.signal?.throwIfAborted();
    delete body.provider;
    body.model = FALLBACK_MODEL;
    const headers = new Headers({ "content-type": "application/json", authorization: `Bearer ${apiKey}` });
    const event: FreeFallbackEvent = {
      primaryModel: JSON.parse(init.body).model,
      fallbackModel: FALLBACK_MODEL,
      reason,
      status: null,
    };
    events.push(event);
    try {
      const response = await send(KILO_URL, { ...init, method: "POST", headers, body: JSON.stringify(body) });
      event.status = response.status;
      return response;
    } catch (error) {
      event.reason += init.signal?.aborted ? " / Kilo cancelado o fuera de plazo" : " / error de conexión con Kilo";
      throw error;
    }
  };
}
