import { Db } from '../db/client';
import type { Env } from '../env';

/**
 * Traza por turno (Fase 6, etapa 1).
 *
 * Estructura, no contenido: se guardan intenciones, campos, motivos, ids,
 * importes en minor units y estados. El texto del cliente nunca se persiste.
 * La escritura es *best-effort*: un fallo al trazar jamás rompe el turno.
 */

export type TurnTraceStatus = 'completed' | 'blocked' | 'failed' | 'skipped';

export interface TurnTraceMeta {
  messageId?: string | null;
  revisionBefore?: number | null;
  revisionAfter?: number | null;
  modelInterpret?: string | null;
  modelGenerate?: string | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  tokensCached?: number | null;
}

export interface TurnTraceInput {
  conversationId: string;
  channel?: string | null;
  messageCount?: number;
}

const MAX_DEPTH = 4;
const MAX_ITEMS = 40;
const MAX_STRING = 160;

// Keys whose value is raw customer/assistant text. They are replaced by a
// length marker so a trace can still be useful without storing conversation.
const TEXT_KEYS = new Set([
  'text', 'content', 'message', 'messages', 'evidence', 'prompt', 'body',
  'query', 'replyText', 'question', 'pendingQuestion', 'clarification',
]);

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const SECRET = /\b(?:sk-[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{12,}|Bearer\s+[A-Za-z0-9._-]{8,})\b/gi;
// Phones with separators (spaces, dots, dashes) or 9+ contiguous digits.
// Numbers such as prices (9000), minor units or UUIDs stay readable.
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
const PAYMENT_REF = /\b(?:operaci[oó]n|referencia|ref|nro|número)\s*[:#]?\s*\d{4,}\b/gi;

function redactPhones(value: string): string {
  return value.replace(PHONE, match => {
    // A UUID or ISO timestamp shares digits and dashes but is not a phone.
    if (/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(match)) return match;
    return match.replace(/\D/g, '').length >= 9 ? '[phone]' : match;
  });
}

function redactString(value: string): string {
  const clean = redactPhones(value
    .replace(SECRET, '[secret]')
    .replace(EMAIL, '[email]')
    .replace(PAYMENT_REF, '[payment-ref]'));
  return clean.length > MAX_STRING ? `${clean.slice(0, MAX_STRING)}…` : clean;
}

/** Redacts a value recursively before it is persisted. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return redactString(value);
  if (depth >= MAX_DEPTH) return '[depth]';
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map(item => redactValue(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (TEXT_KEYS.has(key)) {
        out[`${key}Chars`] = typeof item === 'string' ? item.length : Array.isArray(item) ? item.length : 0;
        continue;
      }
      out[key] = redactValue(item, depth + 1);
    }
    return out;
  }
  return String(value);
}

/** Reads the turn-trace switch and sampling rate from the environment. */
export function traceEnabled(env: Pick<Env, 'TURN_TRACE' | 'TURN_TRACE_SAMPLE'>): boolean {
  if (env.TURN_TRACE === 'off' || env.TURN_TRACE === '0' || env.TURN_TRACE === 'false') return false;
  const sample = env.TURN_TRACE_SAMPLE === undefined ? 1 : Number(env.TURN_TRACE_SAMPLE);
  if (!Number.isFinite(sample) || sample <= 0) return false;
  if (sample >= 1) return true;
  return Math.random() < sample;
}

export class TurnTrace {
  readonly turnId: string;
  readonly conversationId: string;
  readonly channel: string | null;
  readonly startedAt: number;

  private readonly env: Env;
  private readonly stages: Record<string, unknown> = {};
  private readonly meta: TurnTraceMeta = {};
  private status: TurnTraceStatus = 'completed';
  private outcome: string | null = null;
  private error: string | null = null;
  private finished = false;

  constructor(env: Env, input: TurnTraceInput) {
    this.env = env;
    this.turnId = crypto.randomUUID();
    this.conversationId = input.conversationId;
    this.channel = input.channel ?? null;
    this.startedAt = Date.now();
    if (input.messageCount !== undefined) this.stage('ingest', { count: input.messageCount, channel: this.channel });
  }

  private readonly executed: string[] = [];

  tool(name: string): void {
    this.executed.push(name);
  }

  /** Merges structured data into a named stage. */
  stage(name: string, data: Record<string, unknown>): this {
    const current = this.stages[name];
    const base = current && typeof current === 'object' && !Array.isArray(current) ? current as Record<string, unknown> : {};
    this.stages[name] = { ...base, ...data };
    return this;
  }

  metaInfo(meta: TurnTraceMeta): this {
    Object.assign(this.meta, meta);
    return this;
  }

  /** Marks the turn as intentionally not answered (paused, takeover, etc.). */
  skip(reason: string): this {
    this.status = 'skipped';
    this.outcome = reason;
    this.stage('skip', { reason });
    return this;
  }

  fail(error: unknown): this {
    this.status = 'failed';
    this.error = redactString(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    return this;
  }

  /** Persists the trace. Never throws. */
  async finish(): Promise<void> {
    if (this.finished) return;
    this.finished = true;
    try {
      const db = new Db(this.env.DB);
      // Only a completed turn that answered has a reply to describe. Looking at
      // the last message of the conversation would attribute an old reply to a
      // skipped/failed turn.
      const last = this.status === 'completed'
        ? await db.first<{ content: string }>(
            "SELECT content FROM messages WHERE conversation_id=? AND role='assistant' AND created_at>=? ORDER BY created_at DESC,id DESC LIMIT 1",
            [this.conversationId, this.startedAt],
          )
        : null;
      if (last) {
        const reply = this.stages.reply as { route?: string; origin?: string } | undefined;
        const origin = reply?.origin ?? (reply?.route === 'acceptance' ? 'acceptance'
          : ['quote', 'catalog', 'registration'].includes(reply?.route ?? '') ? 'commercialReply' : 'policy');
        this.stage('reply', { chars: last.content.length, origin });
        this.outcome = this.outcome ?? (reply?.route === 'quote' ? 'quote' : 'reply');
      }
      const payload = {
        turnId: this.turnId,
        conversationId: this.conversationId,
        status: this.status,
        outcome: this.outcome,
        durationMs: Date.now() - this.startedAt,
        toolsExecuted: this.executed,
        ...this.stages,
      };
      await db.run(
        `INSERT INTO turn_traces
          (turn_id,conversation_id,message_id,channel,status,outcome,started_at,duration_ms,
           revision_before,revision_after,model_interpret,model_generate,tokens_in,tokens_out,tokens_cached,error,trace)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          this.turnId,
          this.conversationId,
          this.meta.messageId ?? null,
          this.channel,
          this.status,
          this.outcome,
          this.startedAt,
          Date.now() - this.startedAt,
          this.meta.revisionBefore ?? null,
          this.meta.revisionAfter ?? null,
          this.meta.modelInterpret ?? null,
          this.meta.modelGenerate ?? null,
          this.meta.tokensIn ?? null,
          this.meta.tokensOut ?? null,
          this.meta.tokensCached ?? null,
          this.error,
          // This UUID is generated locally. A numeric prefix can resemble a phone.
          JSON.stringify({ ...redactValue(payload) as Record<string, unknown>, turnId: this.turnId }),
        ],
      );
    } catch (error) {
      console.warn('[turnTrace]', error instanceof Error ? error.message : String(error));
    }
  }
}

/** Creates a trace for a turn, or undefined when tracing is disabled/sampled out. */
export function createTurnTrace(env: Env, input: TurnTraceInput): TurnTrace | undefined {
  return traceEnabled(env) ? new TurnTrace(env, input) : undefined;
}
