import { Db } from '../db/client';
import type { Env } from '../env';
import { monthIaCostUsd } from '../budget';

/**
 * Métricas de producción (Fase 6, etapa 2) sobre `turn_traces`.
 *
 * Son lecturas: no tocan el estado del bot ni escriben nada. Las definiciones
 * son conservadoras y quedan documentadas al lado de cada métrica para que
 * nadie las lea como una verdad absoluta.
 *
 * Si la tabla de trazas todavía no existe (por ejemplo, antes de aplicar el
 * esquema en producción), `productionMetrics` devuelve `null` y el panel
 * muestra un aviso neutro en lugar de romperse.
 */

export interface TurnTraceRow {
  turnId: string;
  conversationId: string;
  status: string;
  outcome: string | null;
  startedAt: number;
  durationMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  trace: TraceShape;
}

export interface TraceShape {
  interpret?: {
    intent?: string;
    action?: string | null;
    targetId?: string | null;
    accepted?: string[];
    rejected?: Array<{ field: string; reason: string }>;
  };
  state?: { pendingKind?: string | null; pendingOfferId?: string | null; revision?: number | null };
  policy?: { plan?: string; reason?: string };
  catalog?: { status?: string; matches?: number };
  knowledge?: { found?: boolean; count?: number };
  acceptance?: { requested?: boolean; accepted?: boolean; status?: string; proposalId?: string | null };
  reply?: { route?: string; chars?: number };
}

export interface MetricExtras {
  /** Quotes for non-Senior offers inside the window, with their offer id. */
  cheapQuotes?: Array<{ conversationId: string; offerId: string; category: string | null }>;
  duplicateQuotes?: number;
  duplicateOpenTickets?: number;
  duplicatePayments?: number;
  duplicateReceipts?: number;
  paymentsWithoutProposal?: number;
  costUsdMonth?: number | null;
}

export interface ProductionMetrics {
  windowDays: number;
  from: number;
  turns: number;
  conversations: number;
  completed: number;
  skipped: number;
  failed: number;
  routes: Record<string, number>;
  m1: { repeatedQuestions: number };
  m2: { informationTurns: number; withoutSource: number };
  m3: { cheapQuotes: number; improperAlternatives: number };
  m4: { blockedAcceptances: number; byReason: Record<string, number>; paymentsWithoutProposal: number };
  m5: { duplicateQuotes: number; duplicateOpenTickets: number; duplicatePayments: number; duplicateReceipts: number };
  m6: { blocked: number; recovered: number };
  m7: { p50Ms: number | null; p95Ms: number | null; byRoute: Array<{ route: string; turns: number; p50Ms: number | null; p95Ms: number | null }> };
  m8: { tokensIn: number; tokensOut: number; costUsdMonth: number | null };
}

export function parseTrace(raw: unknown): TraceShape {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return value && typeof value === 'object' ? value as TraceShape : {};
  } catch {
    return {};
  }
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function groupByConversation(turns: TurnTraceRow[]): Map<string, TurnTraceRow[]> {
  const byConversation = new Map<string, TurnTraceRow[]>();
  for (const turn of turns) {
    const list = byConversation.get(turn.conversationId) ?? [];
    list.push(turn);
    byConversation.set(turn.conversationId, list);
  }
  for (const list of byConversation.values()) list.sort((a, b) => a.startedAt - b.startedAt);
  return byConversation;
}

/**
 * M1 — Preguntas repetidas: dos turnos seguidos de la misma conversación
 * empiezan con la misma pregunta pendiente (el turno anterior no la resolvió).
 */
function repeatedQuestions(turns: TurnTraceRow[]): number {
  let repeats = 0;
  for (const list of groupByConversation(turns).values()) {
    for (let i = 1; i < list.length; i++) {
      if (list[i - 1].status !== 'completed' || list[i].status !== 'completed') continue;
      const previous = list[i - 1].trace.state?.pendingKind ?? null;
      const current = list[i].trace.state?.pendingKind ?? null;
      if (previous && current && previous === current) repeats++;
    }
  }
  return repeats;
}

/**
 * M2 — Dudas sin fuente: turnos informativos resueltos por el modelo donde no
 * se recuperó conocimiento ni se encontró catálogo. Es una señal, no una
 * prueba: el modelo pudo haber respondido desde el prompt. Las rutas fijas
 * (política, catálogo, continuidad) ya tienen una fuente por diseño.
 */
function unresolvedInformation(turns: TurnTraceRow[]): { informationTurns: number; withoutSource: number } {
  let informationTurns = 0;
  let withoutSource = 0;
  for (const turn of turns) {
    if (turn.status !== 'completed' || turn.trace.interpret?.intent !== 'information') continue;
    if (turn.trace.reply?.route !== 'model') continue;
    informationTurns++;
    if (turn.trace.knowledge?.found !== true && turn.trace.catalog?.status !== 'found') withoutSource++;
  }
  return { informationTurns, withoutSource };
}

/** M6 — Recuperación: tras un rechazo explícito, la conversación volvió a avanzar. */
function acceptanceRecovery(turns: TurnTraceRow[]): { blocked: number; recovered: number } {
  let blocked = 0;
  let recovered = 0;
  for (const list of groupByConversation(turns).values()) {
    for (let i = 0; i < list.length; i++) {
      const acceptance = list[i].trace.acceptance;
      if (!acceptance?.requested || acceptance.accepted) continue;
      blocked++;
      if (list.slice(i + 1).some(turn => turn.status === 'completed' && turn.trace.reply?.route)) recovered++;
    }
  }
  return { blocked, recovered };
}

export function computeMetrics(rows: TurnTraceRow[], extras: MetricExtras = {}, windowDays = 30, now = Date.now()): ProductionMetrics {
  const completedRows = rows.filter(row => row.status === 'completed');

  const routes: Record<string, number> = {};
  for (const row of completedRows) {
    const route = row.trace.reply?.route ?? 'none';
    routes[route] = (routes[route] ?? 0) + 1;
  }

  const byRoute = Object.keys(routes).map(route => {
    const durations = completedRows
      .filter(row => (row.trace.reply?.route ?? 'none') === route)
      .map(row => row.durationMs ?? 0)
      .filter(ms => ms > 0);
    return { route, turns: routes[route], p50Ms: percentile(durations, 50), p95Ms: percentile(durations, 95) };
  }).sort((a, b) => b.turns - a.turns);

  const durations = completedRows.map(row => row.durationMs ?? 0).filter(ms => ms > 0);

  const blockedByReason: Record<string, number> = {};
  let blockedAcceptances = 0;
  for (const row of completedRows) {
    const acceptance = row.trace.acceptance;
    if (!acceptance?.requested || acceptance.accepted) continue;
    blockedAcceptances++;
    const reason = acceptance.status ?? 'no_proposal';
    blockedByReason[reason] = (blockedByReason[reason] ?? 0) + 1;
  }

  // A cheaper category is only improper when the customer never asked for it
  // or for a lower price. Conversations without traces are excluded: absence
  // of evidence is not evidence of a bad quote.
  const tracedConversations = new Set(rows.map(row => row.conversationId));
  const explicitConcern = new Set(
    rows.filter(row => row.trace.interpret?.accepted?.includes('priceConcern')).map(row => row.conversationId),
  );
  const requestedOffers = new Map<string, Set<string>>();
  for (const row of rows) {
    const targetId = row.trace.interpret?.targetId;
    if (!targetId) continue;
    const set = requestedOffers.get(row.conversationId) ?? new Set<string>();
    set.add(targetId);
    requestedOffers.set(row.conversationId, set);
  }
  const cheapQuotes = extras.cheapQuotes ?? [];
  const improperAlternatives = cheapQuotes
    .filter(quote => tracedConversations.has(quote.conversationId)
      && !explicitConcern.has(quote.conversationId)
      && !requestedOffers.get(quote.conversationId)?.has(quote.offerId))
    .length;

  return {
    windowDays,
    from: now - windowDays * 86_400_000,
    turns: rows.length,
    conversations: new Set(rows.map(row => row.conversationId)).size,
    completed: completedRows.length,
    skipped: rows.filter(row => row.status === 'skipped').length,
    failed: rows.filter(row => row.status === 'failed').length,
    routes,
    m1: { repeatedQuestions: repeatedQuestions(rows) },
    m2: unresolvedInformation(rows),
    m3: { cheapQuotes: cheapQuotes.length, improperAlternatives },
    m4: {
      blockedAcceptances,
      byReason: blockedByReason,
      paymentsWithoutProposal: extras.paymentsWithoutProposal ?? 0,
    },
    m5: {
      duplicateQuotes: extras.duplicateQuotes ?? 0,
      duplicateOpenTickets: extras.duplicateOpenTickets ?? 0,
      duplicatePayments: extras.duplicatePayments ?? 0,
      duplicateReceipts: extras.duplicateReceipts ?? 0,
    },
    m6: acceptanceRecovery(rows),
    m7: { p50Ms: percentile(durations, 50), p95Ms: percentile(durations, 95), byRoute },
    m8: {
      tokensIn: completedRows.reduce((sum, row) => sum + (row.tokensIn ?? 0), 0),
      tokensOut: completedRows.reduce((sum, row) => sum + (row.tokensOut ?? 0), 0),
      costUsdMonth: extras.costUsdMonth ?? null,
    },
  };
}

/** Loads the window of traces plus the commercial counters, read-only. */
export async function productionMetrics(env: Env, days = 30, now = Date.now()): Promise<ProductionMetrics | null> {
  const db = new Db(env.DB);
  const since = now - days * 86_400_000;

  try {
    const rows = await db.all<{
      turn_id: string; conversation_id: string; status: string; outcome: string | null;
      started_at: number; duration_ms: number | null; tokens_in: number | null; tokens_out: number | null; trace: string;
    }>(
      `SELECT turn_id,conversation_id,status,outcome,started_at,duration_ms,tokens_in,tokens_out,trace
       FROM turn_traces WHERE started_at>=? ORDER BY started_at ASC`,
      [since],
    );

    const [cheapQuotes, duplicateQuotes, duplicateOpenTickets, duplicatePayments, duplicateReceipts, paymentsWithoutProposal, cost] = await Promise.all([
      db.all<{ conversationId: string; offerId: string; category: string | null }>(
        `SELECT q.conversation_id AS conversationId, q.offer_id AS offerId, COALESCE(o.category,'') AS category
         FROM commercial_quotes q JOIN commercial_offers o ON o.id=q.offer_id
         WHERE q.created_at>=? AND COALESCE(o.category,'')<>'Senior'`,
        [since],
      ),
      db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (
           SELECT conversation_id,offer_id,offer_version FROM commercial_quotes WHERE created_at>=?
           GROUP BY conversation_id,offer_id,offer_version HAVING COUNT(*)>1)`,
        [since],
      ),
      db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (
           SELECT conversation_id FROM tickets WHERE status!='resolved' AND conversation_id IS NOT NULL
           GROUP BY conversation_id HAVING COUNT(*)>1)`,
      ),
      db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (
           SELECT quote_id FROM commercial_payments GROUP BY quote_id HAVING COUNT(*)>1)`,
      ),
      db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (
           SELECT payment_id FROM payment_receipts WHERE payment_id IS NOT NULL
           GROUP BY payment_id HAVING COUNT(*)>1)`,
      ),
      db.first<{ n: number }>(
        `SELECT COUNT(*) AS n FROM commercial_payments p
         LEFT JOIN commercial_quotes q ON q.id=p.quote_id WHERE q.id IS NULL`,
      ),
      monthIaCostUsd(db, now).catch(() => null),
    ]);

    return computeMetrics(
      rows.map(row => ({
        turnId: row.turn_id,
        conversationId: row.conversation_id,
        status: row.status,
        outcome: row.outcome,
        startedAt: row.started_at,
        durationMs: row.duration_ms,
        tokensIn: row.tokens_in,
        tokensOut: row.tokens_out,
        trace: parseTrace(row.trace),
      })),
      {
        cheapQuotes,
        duplicateQuotes: duplicateQuotes?.n ?? 0,
        duplicateOpenTickets: duplicateOpenTickets?.n ?? 0,
        duplicatePayments: duplicatePayments?.n ?? 0,
        duplicateReceipts: duplicateReceipts?.n ?? 0,
        paymentsWithoutProposal: paymentsWithoutProposal?.n ?? 0,
        costUsdMonth: cost,
      },
      days,
      now,
    );
  } catch (error) {
    // Missing table (schema not applied yet) or a commercial table absent on
    // another installation: the panel must still render.
    console.warn('[metrics]', error instanceof Error ? error.message : String(error));
    return null;
  }
}
