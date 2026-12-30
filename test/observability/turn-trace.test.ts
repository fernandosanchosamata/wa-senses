import { describe, it, expect, afterEach } from 'vitest';
import type { Miniflare } from 'miniflare';
import { createTestMiniflare } from '../helpers/miniflareSetup';
import { ConversationsRepo } from '../../src/db/conversations';
import { MessagesRepo } from '../../src/db/messages';
import { Db } from '../../src/db/client';
import { createTurnTrace, redactValue, traceEnabled, TurnTrace } from '../../src/observability/turn-trace';
import type { Env } from '../../src/env';

let mf: Miniflare | undefined;

afterEach(async () => {
  await mf?.dispose();
  mf = undefined;
});

async function testEnv(extra: Partial<Env> = {}): Promise<Env> {
  mf = await createTestMiniflare();
  return { DB: await mf.getD1Database('DB'), ...extra } as unknown as Env;
}

describe('turn trace redaction', () => {
  it('removes phones, emails, secrets and payment references', () => {
    const redacted = redactValue({
      note: 'llamar al +51 987 654 321 o escribir a persona@example.com',
      key: 'sk-abcdef1234567890',
      payment: 'operación: 123456789',
      amountMinor: 9000,
      ok: true,
    }) as Record<string, unknown>;

    expect(String(redacted.note)).not.toContain('987');
    expect(String(redacted.note)).not.toContain('persona@example.com');
    expect(String(redacted.key)).toBe('[secret]');
    expect(String(redacted.note)).toContain('[phone]');
    expect(String(redacted.note)).toContain('[email]');
    expect(String(redacted.payment)).toBe('[payment-ref]');
    // Structural numbers survive: they are the point of the trace.
    expect(redacted.amountMinor).toBe(9000);
    expect(redacted.ok).toBe(true);
  });

  it('keeps uuid identifiers and amounts readable', () => {
    const uuid = '415d0a92-5181-4fd1-86f3-2664f4457acf';
    expect(redactValue({ id: uuid, amountMinor: 9000, turnId: uuid })).toEqual({ id: uuid, amountMinor: 9000, turnId: uuid });
  });

  it('replaces raw text keys with their length', () => {
    const redacted = redactValue({ text: 'mi hijo se porta mal', evidence: 'algo', nested: { content: 'hola' } }) as Record<string, any>;
    expect(redacted.textChars).toBe(20);
    expect(redacted.evidenceChars).toBe(4);
    expect(redacted.nested.contentChars).toBe(4);
    expect(JSON.stringify(redacted)).not.toContain('hijo');
  });
});

describe('response attribution', () => {
  it('keeps retrieval separate from the origin of a commercial reply', async () => {
    const env = await testEnv();
    const db = new Db(env.DB);
    const conversation = await new ConversationsRepo(db).getOrCreate('zernio','trace-source');
    const trace = new TurnTrace(env,{conversationId:conversation.id});
    trace.tool('searchKb');
    trace.tool('quoteService');
    trace.stage('reply',{route:'commercialReply',origin:'commercialReply'});
    await new MessagesRepo(db).append(conversation.id,'assistant','Respuesta comercial',{
      toolCalls:[{toolName:'searchKb',automatic:true},{toolName:'quoteService'}],
    });
    await trace.finish();
    const row = await db.first<{trace:string}>('SELECT trace FROM turn_traces WHERE turn_id=?',[trace.turnId]);
    const data = JSON.parse(row!.trace);
    expect(data.toolsExecuted).toEqual(['searchKb','quoteService']);
    expect(data.reply).toMatchObject({origin:'commercialReply',chars:'Respuesta comercial'.length});
    expect(data.reply.tool).toBeUndefined();
  });
});

describe('trace toggles', () => {
  it('is enabled by default and honours off/sampling', () => {
    expect(traceEnabled({} as Env)).toBe(true);
    expect(traceEnabled({ TURN_TRACE: 'off' } as Env)).toBe(false);
    expect(traceEnabled({ TURN_TRACE_SAMPLE: '0' } as Env)).toBe(false);
    expect(traceEnabled({ TURN_TRACE_SAMPLE: '1' } as Env)).toBe(true);
  });

  it('createTurnTrace returns undefined when disabled', () => {
    expect(createTurnTrace({ TURN_TRACE: 'off' } as Env, { conversationId: 'c1' })).toBeUndefined();
  });
});

describe('TurnTrace persistence', () => {
  it('writes a completed row with stages and no raw customer text', async () => {
    const env = await testEnv();
    const trace = new TurnTrace(env, { conversationId: 'conv-trace-1', channel: 'zernio', messageCount: 2 });
    // A UUID prefix with only digits used to be redacted like a telephone.
    Object.defineProperty(trace,'turnId',{value:'69493029-217b-4b98-905d-903dad5a99de'});
    trace.stage('interpret', { intent: 'care_request', action: 'none', rejected: [{ field: 'priceConcern', reason: 'evidence_not_literal' }] });
    trace.stage('policy', { plan: 'inform', reason: 'information' });
    trace.metaInfo({ modelInterpret: 'test-model', tokensIn: 120, tokensOut: 30 });
    await trace.finish();

    const db = new Db(env.DB);
    const row = await db.first<{ status: string; outcome: string | null; trace: string; model_interpret: string; tokens_in: number }>(
      'SELECT status,outcome,trace,model_interpret,tokens_in FROM turn_traces WHERE turn_id=?',
      [trace.turnId],
    );
    expect(row).toBeTruthy();
    expect(row!.status).toBe('completed');
    expect(row!.model_interpret).toBe('test-model');
    expect(row!.tokens_in).toBe(120);
    const parsed = JSON.parse(row!.trace);
    expect(parsed.interpret.intent).toBe('care_request');
    expect(parsed.interpret.rejected[0]).toEqual({ field: 'priceConcern', reason: 'evidence_not_literal' });
    expect(parsed.policy.plan).toBe('inform');
    expect(parsed.turnId).toBe(trace.turnId);
  });

  it('records skips and failures without throwing', async () => {
    const env = await testEnv();
    const skipped = new TurnTrace(env, { conversationId: 'conv-trace-2' });
    skipped.skip('human_takeover');
    await skipped.finish();

    const failed = new TurnTrace(env, { conversationId: 'conv-trace-3' });
    failed.fail(new Error('boom sk-abcdef1234567890'));
    await failed.finish();

    const db = new Db(env.DB);
    const rows = await db.all<{ status: string; outcome: string | null; error: string | null }>(
      'SELECT status,outcome,error FROM turn_traces WHERE conversation_id IN (?,?) ORDER BY started_at',
      ['conv-trace-2', 'conv-trace-3'],
    );
    expect(rows.some(row => row.status === 'skipped' && row.outcome === 'human_takeover')).toBe(true);
    const failure = rows.find(row => row.status === 'failed');
    expect(failure?.error).toContain('[secret]');
    expect(failure?.error).not.toContain('sk-abcdef');
  });

  it('never throws when the database write fails', async () => {
    const env = { DB: {} } as unknown as Env;
    const trace = new TurnTrace(env, { conversationId: 'conv-trace-4' });
    await expect(trace.finish()).resolves.toBeUndefined();
  });

  it('writes once even if finish is called twice', async () => {
    const env = await testEnv();
    const trace = new TurnTrace(env, { conversationId: 'conv-trace-5' });
    await trace.finish();
    await trace.finish();
    const db = new Db(env.DB);
    const count = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM turn_traces WHERE conversation_id=?', ['conv-trace-5']);
    expect(count!.n).toBe(1);
  });
});
