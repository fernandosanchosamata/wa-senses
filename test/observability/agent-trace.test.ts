import { describe, expect, it } from 'vitest';
import { createSensesScenario, runScenarioTurn } from '../helpers/sensesScenario';

describe('Fase 6 - traza por turno en la orquestación real', () => {
  it('registra interpretación, política y respuesta sin guardar el texto del cliente', async () => {
    const sc = await createSensesScenario({ channelUserId: 'f6-trace-on' });
    try {
      const turn = await runScenarioTurn(sc, 'Quiero terapia para mi hijo', {
        understanding: { intent: 'care_request', answeredField: 'recipient', facts: { patientSubject: 'hijo' } },
      });
      expect(turn.reply.length).toBeGreaterThan(0);

      const rows = await sc.db.all<{ status: string; outcome: string | null; message_id: string | null; trace: string }>(
        'SELECT status,outcome,message_id,trace FROM turn_traces WHERE conversation_id=?',
        [sc.conversationId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('completed');
      expect(rows[0].message_id).toBeTruthy();

      const trace = JSON.parse(rows[0].trace);
      expect(trace.conversationId).toBe(sc.conversationId);
      expect(trace.ingest.count).toBe(1);
      expect(trace.interpret.intent).toBe('care_request');
      expect(trace.interpret.fields).toContain('patientSubject');
      expect(trace.reply.chars).toBeGreaterThan(0);

      // The raw customer text must never reach the trace.
      const serialized = JSON.stringify(trace);
      expect(serialized).not.toContain('Quiero terapia');
      expect(serialized).not.toContain('mi hijo');
    } finally {
      await sc.dispose();
    }
  });

  it('no escribe trazas cuando TURN_TRACE=off', async () => {
    const sc = await createSensesScenario({ channelUserId: 'f6-trace-off' });
    try {
      (sc.env as any).TURN_TRACE = 'off';
      await runScenarioTurn(sc, 'Quiero terapia para mi hijo', {
        understanding: { intent: 'care_request', facts: { patientSubject: 'hijo' } },
      });
      const rows = await sc.db.all('SELECT turn_id FROM turn_traces WHERE conversation_id=?', [sc.conversationId]);
      expect(rows).toHaveLength(0);
    } finally {
      await sc.dispose();
    }
  });

  it('registra un turno omitido cuando el equipo ya tomó el caso', async () => {
    const sc = await createSensesScenario({ channelUserId: 'f6-trace-takeover' });
    try {
      await sc.db.run(
        "INSERT INTO tickets (id,conversation_id,summary,transcript,status,created_at) VALUES (?,?,?,?,?,?)",
        ['ticket-f6', sc.conversationId, 'Caso tomado por el equipo', '', 'in_progress', Date.now()],
      );
      await runScenarioTurn(sc, 'Hola, quiero terapia');
      const rows = await sc.db.all<{ status: string; outcome: string | null }>(
        'SELECT status,outcome FROM turn_traces WHERE conversation_id=?',
        [sc.conversationId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('skipped');
      expect(rows[0].outcome).toBe('human_takeover');
    } finally {
      await sc.dispose();
    }
  });
});
