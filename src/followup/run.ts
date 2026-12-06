/** SENSES follow-up entry point. Production always uses the commercial policy.
 * Legacy candidate helpers remain exported for compatibility. */
import type { Env } from "../env";
import { Db } from "../db/client";

/** Ventana de elegibilidad medida desde el último mensaje del cliente. */
export const MIN_IDLE_MS = 3 * 60 * 60 * 1000; // 3 h
export const MAX_IDLE_MS = 20 * 60 * 60 * 1000; // 20 h (margen vs. las 24 h)

export type FollowupReason = "hot" | "active";

export interface FollowupCandidate {
  id: string;
  channel: string;
  channel_user_id: string;
  display_name: string | null;
  reason: FollowupReason;
}

interface CandidateRow {
  id: string;
  channel: string;
  channel_user_id: string;
  display_name: string | null;
  sale_opportunity: number | null;
  user_msgs: number;
}

/** Conversaciones que ameritan follow-up ahora mismo. */
export async function pickFollowupCandidates(
  env: Env,
  now: number,
  limit: number,
): Promise<FollowupCandidate[]> {
  const db = new Db(env.DB);
  const rows = await db.all<CandidateRow>(
    `SELECT * FROM (
       SELECT c.id, c.channel, c.channel_user_id, c.display_name,
         i.sale_opportunity,
         (SELECT MAX(created_at) FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user') AS last_user_at,
         (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user') AS user_msgs,
         (SELECT role FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_role
       FROM conversations c
       LEFT JOIN conversation_insights i ON i.conversation_id = c.id
       LEFT JOIN followup_sends f ON f.conversation_id = c.id
       INNER JOIN communication_preferences cp ON cp.conversation_id=c.id AND cp.promotional_opt_in=1
       WHERE f.conversation_id IS NULL
         AND c.channel != 'instagram'
         AND (c.paused_until IS NULL OR c.paused_until < ?)
         AND NOT EXISTS (SELECT 1 FROM tickets safety WHERE safety.conversation_id=c.id AND safety.category='safety' AND safety.status!='resolved')
     )
     WHERE last_user_at IS NOT NULL
       AND last_user_at <= ? AND last_user_at >= ?
       AND last_role = 'assistant'
       AND (COALESCE(sale_opportunity, 0) = 1 OR user_msgs >= 4)
     ORDER BY COALESCE(sale_opportunity, 0) DESC, user_msgs DESC
     LIMIT ?`,
    [now, now - MIN_IDLE_MS, now - MAX_IDLE_MS, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    channel: r.channel,
    channel_user_id: r.channel_user_id,
    display_name: r.display_name,
    reason: (r.sale_opportunity ?? 0) === 1 ? "hot" : "active",
  }));
}

export interface RunFollowupsResult {
  sent: number;
  skipped: number;
  errors: number;
}

export async function runFollowups(
  env: Env,
  opts: { now?: number; limit?: number; dailyCap?: number } = {},
): Promise<RunFollowupsResult> {
  const now = opts.now ?? Date.now();
  const limit = opts.limit ?? 6;
  const dailyCap = opts.dailyCap ?? 30;
  const { runCommercialFollowups }=await import('../commerce/followup');
  return runCommercialFollowups(env,now,limit,dailyCap);
}
