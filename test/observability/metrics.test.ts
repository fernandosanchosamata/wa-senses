import { afterEach, describe, expect, it } from 'vitest';
import type { Miniflare } from 'miniflare';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { Db } from '../../src/db/client';
import type { Env } from '../../src/env';
import { computeMetrics, parseTrace, productionMetrics, type TurnTraceRow } from '../../src/observability/metrics';

let mf: Miniflare | undefined;

afterEach(async () => {
  await mf?.dispose();
  mf = undefined;
});

async function testEnv(): Promise<{ env: Env; db: Db }> {
  mf = await createTestMiniflare();
  const db = new Db(await mf.getD1Database('DB'));
  return { env: { DB: db.d1 } as unknown as Env, db };
}

const now = Date.UTC(2026, 11, 11, 12, 0, 0);

function turn(overrides: Partial<TurnTraceRow> & Pick<TurnTraceRow, 'conversationId' | 'startedAt'>): TurnTraceRow {
  return {
    turnId: crypto.randomUUID(),
    status: 'completed',
    outcome: null,
    durationMs: 1000,
    tokensIn: 100,
    tokensOut: 20,
    trace: {},
    ...overrides,
  };
}

describe('computeMetrics', () => {
  it('detecta preguntas repetidas y dudas informativas sin fuente', () => {
    const rows = [
      turn({ conversationId: 'a', startedAt: 1, trace: { state: { pendingKind: 'visit' } } }),
      turn({ conversationId: 'a', startedAt: 2, trace: { state: { pendingKind: 'visit' } } }),
      turn({ conversationId: 'b', startedAt: 3, trace: { interpret: { intent: 'information' }, reply: { route: 'model' } } }),
      turn({ conversationId: 'b', startedAt: 4, trace: { interpret: { intent: 'information' }, knowledge: { found: true, count: 2 }, reply: { route: 'model' } } }),
      // A fixed route already has a source: it is not an unsourced doubt.
      turn({ conversationId: 'c', startedAt: 5, trace: { interpret: { intent: 'information' }, reply: { route: 'policy' } } }),
    ];
    const metrics = computeMetrics(rows, {}, 30, now);
    expect(metrics.m1.repeatedQuestions).toBe(1);
    expect(metrics.m2).toEqual({ informationTurns: 2, withoutSource: 1 });
  });

  it('marca una alternativa barata como indebida solo sin motivo ni pedido explícito', () => {
    const rows = [
      turn({ conversationId: 'con-preocupacion', startedAt: 1, trace: { interpret: { accepted: ['priceConcern'] } } }),
      turn({ conversationId: 'con-pedido', startedAt: 2, trace: { interpret: { targetId: 'oferta-junior' } } }),
      turn({ conversationId: 'sin-motivo', startedAt: 3, trace: { interpret: { accepted: [] } } }),
    ];
    const metrics = computeMetrics(rows, {
      cheapQuotes: [
        { conversationId: 'con-preocupacion', offerId: 'oferta-junior', category: 'Junior' },
        { conversationId: 'con-pedido', offerId: 'oferta-junior', category: 'Junior' },
        { conversationId: 'sin-motivo', offerId: 'oferta-junior', category: 'Junior' },
        // A quote without traces is ignored: no evidence, no accusation.
        { conversationId: 'sin-traza', offerId: 'oferta-junior', category: 'Junior' },
      ],
    }, 30, now);
    expect(metrics.m3).toEqual({ cheapQuotes: 4, improperAlternatives: 1 });
  });

  it('cuenta aceptaciones bloqueadas por motivo y su recuperación', () => {
    const rows = [
      turn({ conversationId: 'a', startedAt: 1, trace: { acceptance: { requested: true, accepted: false, status: 'no_explicit_acceptance' } } }),
      turn({ conversationId: 'a', startedAt: 2, trace: { reply: { route: 'continuity' } } }),
      turn({ conversationId: 'b', startedAt: 3, trace: { acceptance: { requested: true, accepted: false, status: 'quote_expired' } } }),
    ];
    const metrics = computeMetrics(rows, {}, 30, now);
    expect(metrics.m4.blockedAcceptances).toBe(2);
    expect(metrics.m4.byReason).toEqual({ no_explicit_acceptance: 1, quote_expired: 1 });
    expect(metrics.m6).toEqual({ blocked: 2, recovered: 1 });
  });

  it('calcula percentiles y costo agregado', () => {
    const rows = [
      turn({ conversationId: 'a', startedAt: 1, durationMs: 100, tokensIn: 100, tokensOut: 20, trace: { reply: { route: 'fixed' } } }),
      turn({ conversationId: 'b', startedAt: 2, durationMs: 900, tokensIn: 300, tokensOut: 40, trace: { reply: { route: 'fixed' } } }),
      turn({ conversationId: 'c', startedAt: 3, durationMs: 500, tokensIn: 200, tokensOut: 60, trace: { reply: { route: 'model' } } }),
    ];
    const metrics = computeMetrics(rows, { costUsdMonth: 1.25 }, 30, now);
    expect(metrics.m7.p50Ms).toBe(500);
    expect(metrics.m7.p95Ms).toBe(900);
    expect(metrics.m7.byRoute.find(route => route.route === 'fixed')).toMatchObject({ turns: 2, p50Ms: 100, p95Ms: 900 });
    expect(metrics.m8).toEqual({ tokensIn: 600, tokensOut: 120, costUsdMonth: 1.25 });
  });

  it('ignora el parseo de una traza corrupta', () => {
    expect(parseTrace('{no es json')).toEqual({});
    expect(parseTrace({ reply: { route: 'model' } })).toEqual({ reply: { route: 'model' } });
  });
});

async function insertTrace(db: Db, row: {
  id: string; conversationId: string; startedAt: number; status?: string;
  tokensIn?: number; tokensOut?: number; durationMs?: number; trace: unknown;
}): Promise<void> {
  await db.run(
    `INSERT INTO turn_traces
      (turn_id,conversation_id,message_id,channel,status,outcome,started_at,duration_ms,
       revision_before,revision_after,model_interpret,model_generate,tokens_in,tokens_out,tokens_cached,error,trace)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      row.id, row.conversationId, null, 'zernio', row.status ?? 'completed', null, row.startedAt,
      row.durationMs ?? 1000, null, null, null, null, row.tokensIn ?? 0, row.tokensOut ?? 0, null, null,
      JSON.stringify(row.trace),
    ],
  );
}

describe('productionMetrics sobre D1', () => {
  it('lee trazas reales y detecta repeticiones, alternativas indebidas y duplicados', async () => {
    const { env, db } = await testEnv();
    const since = now - 2 * 86_400_000;

    await insertTrace(db, { id: 't1', conversationId: 'c1', startedAt: since + 10, tokensIn: 120, tokensOut: 30, trace: { state: { pendingKind: 'visit' }, interpret: { intent: 'care_request' } } });
    await insertTrace(db, { id: 't2', conversationId: 'c1', startedAt: since + 20, tokensIn: 80, tokensOut: 10, trace: { state: { pendingKind: 'visit' }, reply: { route: 'sequence' } } });
    await insertTrace(db, { id: 't3', conversationId: 'c2', startedAt: since + 30, trace: { interpret: { intent: 'information', accepted: [] }, reply: { route: 'model' } } });
    await insertTrace(db, { id: 't4', conversationId: 'c3', startedAt: since + 40, trace: { interpret: { intent: 'care_request', accepted: ['priceConcern'] }, reply: { route: 'quote' } } });

    await db.run("INSERT INTO commercial_offers (id,name,category,updated_at) VALUES (?,?,?,?)", ['oferta-junior', 'Junior', 'Junior', since]);
    await db.run("INSERT INTO commercial_offers (id,name,category,updated_at) VALUES (?,?,?,?)", ['oferta-senior', 'Senior', 'Senior', since]);
    for (const [id, conversation, offer, createdAt] of [
      ['q1', 'c2', 'oferta-junior', since + 31],
      ['q2', 'c2', 'oferta-junior', since + 32],
      ['q3', 'c3', 'oferta-junior', since + 41],
      ['q4', 'c4', 'oferta-senior', since + 42],
    ] as const) {
      await db.run(
        "INSERT INTO commercial_quotes (id,conversation_id,offer_id,offer_version,snapshot,created_at,expires_at) VALUES (?,?,?,?,?,?,?)",
        [id, conversation, offer, 1, '{}', createdAt, createdAt + 86_400_000],
      );
    }
    await db.run(
      "INSERT INTO commercial_payments (id,quote_id,conversation_id,amount_minor,created_at) VALUES (?,?,?,?,?)",
      ['p1', 'q3', 'c3', 45000, since + 43],
    );
    for (const index of [1, 2]) {
      await db.run(
        "INSERT INTO payment_receipts (id,conversation_id,message_id,image_index,payment_id,media_type,byte_size,issues,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        [`r${index}`, 'c3', `m${index}`, index, 'p1', 'image/jpeg', 1000, '[]', since + 44],
      );
    }

    const metrics = await productionMetrics(env, 30, now);
    expect(metrics).not.toBeNull();
    expect(metrics!.turns).toBe(4);
    expect(metrics!.conversations).toBe(3);
    expect(metrics!.m1.repeatedQuestions).toBe(1);
    expect(metrics!.m2).toEqual({ informationTurns: 1, withoutSource: 1 });
    // q1/q2 belong to c2 (no price concern), q3 to c3 (explicit concern),
    // q4 is Senior and never counted as a cheap alternative.
    expect(metrics!.m3).toEqual({ cheapQuotes: 3, improperAlternatives: 2 });
    expect(metrics!.m5.duplicateQuotes).toBe(1);
    expect(metrics!.m5.duplicateReceipts).toBe(1);
    expect(metrics!.m8.tokensIn).toBe(200);
  });

  it('devuelve null si la tabla de trazas todavía no existe', async () => {
    const { env, db } = await testEnv();
    await db.run('DROP TABLE turn_traces');
    await expect(productionMetrics(env, 30, now)).resolves.toBeNull();
  });

  it('excluye trazas fuera de la ventana', async () => {
    const { env, db } = await testEnv();
    await insertTrace(db, { id: 'old', conversationId: 'c1', startedAt: now - 40 * 86_400_000, trace: {} });
    await insertTrace(db, { id: 'new', conversationId: 'c2', startedAt: now - 86_400_000, trace: {} });
    const metrics = await productionMetrics(env, 30, now);
    expect(metrics!.turns).toBe(1);
  });
});
