// Per-conversation protection before LLM usage. Counts actual incoming text
// messages, including those still buffered, rather than grouped D1 turns.
import { Db } from "./db/client";

export const SPAM_WINDOW_MS = 60_000;
export const SPAM_ESCALATION_WINDOW_MS = 30 * 60_000;
const SPAM_PAUSES_MS = [60_000, 5 * 60_000, 60 * 60_000];
export interface RepeatSpamState {
  recent: { text: string; at: number }[];
  strikes: number;
  lastStrikeAt: number;
}

/** Fold accents, repeated whitespace and case, preserving punctuation. */
export function normalizeForSpam(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function assessRepeatSpam(
  previous: RepeatSpamState | undefined,
  text: string,
  now = Date.now(),
): { state: RepeatSpamState; pauseMs: number } {
  const norm = normalizeForSpam(text);
  const state: RepeatSpamState = {
    recent: (previous?.recent ?? []).filter(m => m.at > now - SPAM_WINDOW_MS && m.at <= now),
    strikes: previous && now - previous.lastStrikeAt < SPAM_ESCALATION_WINDOW_MS ? previous.strikes : 0,
    lastStrikeAt: previous?.lastStrikeAt ?? 0,
  };
  if (norm.length < 2) return { state, pauseMs: 0 };
  // Bound stored text and number of entries to keep DO state small.
  const key = norm.slice(0, 4000);
  const same = state.recent.filter(m => m.text === key).length;
  state.recent = [...state.recent, { text: key, at: now }].slice(-30);
  if (same < 2) return { state, pauseMs: 0 };
  state.strikes = Math.min(state.strikes + 1, SPAM_PAUSES_MS.length);
  state.lastStrikeAt = now;
  state.recent = [];
  return { state, pauseMs: SPAM_PAUSES_MS[state.strikes - 1] };
}

// ── Tope diario de turnos (backstop anti "ChatGPT gratis") ──────────────────
// El caso fino (preguntas fuera de tema) lo decide el LLM con snoozeUser; este
// tope es un respaldo determinístico de costos, no una prueba de abuso.
// Cuenta 50 registros de usuario en 24h (agrupados por el buffer). Al cruzarlo,
// UNA despedida amable y la conversación descansa 12 horas.

export const DAILY_TURN_CAP = 50;
export const DAILY_CAP_SNOOZE_MS = 12 * 3600_000;
export const DAILY_CAP_MESSAGE =
  "¡Gracias por escribir tanto! Por hoy ya te acompañé un buen rato; si necesitas algo más, con gusto seguimos mañana. 🙌";

export async function isOverDailyCap(
  db: Db,
  conversationId: string,
  now = Date.now(),
): Promise<boolean> {
  const row = await db.first<{ n: number }>(
    `SELECT COUNT(*) as n FROM messages
     WHERE conversation_id = ? AND role = 'user' AND created_at > ?`,
    [conversationId, now - 24 * 3600_000],
  );
  return (row?.n ?? 0) >= DAILY_TURN_CAP;
}
