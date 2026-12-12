/**
 * Fase 5.2.D — recorridos de aceptación y entrega de evidencia.
 *
 * Ejecuta la orquestación real (`SupportAgent.processBuffer()`) sobre D1 aislado
 * con interpretación, modelo y canal simulados. Cada recorrido declara los
 * turnos del usuario y captura la respuesta efectivamente enviada.
 *
 * Los dos incidentes se reproducen en `senses-replay.test.ts`. Este archivo
 * cubre los cinco recorridos de negocio y las comprobaciones que el plan de la
 * Fase 5.2.D pide expresamente: tarifas ausentes/vencidas, reintentos, paciente
 * distinto, interrupciones y consentimiento.
 *
 * Para volcar las transcripciones usadas en el reporte:
 *   SENSES_52D_OUT=docs/fase-5-2-transcripciones.json pnpm exec vitest run test/eval/phase-5-2-d.test.ts
 *
 * No envía mensajes por canales productivos ni modifica datos de producción.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { readConversationState } from '../../src/commerce/conversation-state';
import { loadCatalogContext } from '../../src/commerce/catalog-context';
import { saveAdvice } from '../../src/commerce/advice';
import { CommerceRepo } from '../../src/commerce/repo';
import { TicketsRepo } from '../../src/db/tickets';
import {
  createSensesScenario,
  runScenarioTurn,
  seedPresentedSeniorQuote,
  SENSES_OFFERS,
  type SensesScenario,
  type TurnOptions,
  type TurnResult,
} from '../helpers/sensesScenario';

interface CapturedTurn {
  user: string;
  reply: string;
  quotes: number;
  payments: number;
}

const walks: Record<string, CapturedTurn[]> = {};

async function walkTurn(
  walk: string,
  scenario: SensesScenario,
  text: string,
  options: TurnOptions = {},
): Promise<TurnResult> {
  const result = await runScenarioTurn(scenario, text, options);
  (walks[walk] ??= []).push({
    user: text,
    reply: result.reply,
    quotes: result.quotes,
    payments: result.payments,
  });
  return result;
}

afterAll(() => {
  const dump = process.env.SENSES_52D_OUT;
  if (!dump) return;
  writeFileSync(path.resolve(process.cwd(), dump), JSON.stringify(walks, null, 2));
});

const senior = {
  ...SENSES_OFFERS[0],
  id: 'package-senior',
  name: 'Paquete de terapia individual',
  description: 'Terapia individual presencial',
  sessions: 6,
  price_minor: 45000,
  advance_minor: 5000,
};

describe('Fase 5.2.D — recorridos de negocio', () => {
  it('R1: saludo agrupado, hijo como paciente, precio repetido y saludo que no reinicia', async () => {
    const walk = 'R1-saludo-hijo-precio';
    const sc = await createSensesScenario({ channelUserId: '52d-walk-greeting' });
    try {
      const welcome = await walkTurn(walk, sc, 'hola\nbuenos tardes');
      expect(welcome.reply).toContain('👋✨');
      expect(welcome.payments).toBe(0);

      const child = await walkTurn(
        walk,
        sc,
        'soy pedro, mi hijo tiene problemas en el colegio y no sé a dónde llevarlo',
        {
          understanding: {
            intent: 'care_request',
            answeredField: 'none',
            facts: { patientSubject: 'hijo', relationship: 'hijo', contactGivenName: 'Pedro' },
          },
        },
      );
      expect(child.reply).toContain('Tu hijo');
      expect(child.reply).not.toContain('atención sería para ti');

      const visit = await walkTurn(walk, sc, 'la primera consulta', {
        understanding: { intent: 'answer', answeredField: 'visit', facts: { visit: 'new' } },
      });
      expect(visit.reply).toContain('S/ 90.00');
      expect(visit.reply).toContain('la primera atención de tu hijo');
      expect(visit.quotes).toBe(1);
      expect(visit.payments).toBe(0);

      // Reintento del mismo pedido: se repite la cotización vigente, sin crear otra.
      const priceAgain = await walkTurn(walk, sc, 'y ¿cuánto cuesta?', {
        understanding: {
          intent: 'information',
          answeredField: 'none',
          action: { kind: 'none', evidence: 'cuanto cuesta' },
        },
      });
      expect(priceAgain.reply).toContain('S/ 90.00');
      expect(priceAgain.reply).toContain('S/ 50.00');
      expect(priceAgain.reply).toContain('S/ 40.00');
      expect(priceAgain.reply).not.toContain('Necesito consultar o confirmar la tarifa vigente');
      expect(priceAgain.quotes).toBe(1);
      expect(priceAgain.payments).toBe(0);

      // Un saludo posterior no reinicia el recorrido ni vuelve a saludar.
      const helloAgain = await walkTurn(walk, sc, 'hola', { understanding: { intent: 'other' } });
      expect(helloAgain.reply).not.toContain('Bienvenido');
      expect(helloAgain.reply).toContain('retomemos la Consulta o sesión regular');
      expect(helloAgain.quotes).toBe(1);
      expect(helloAgain.payments).toBe(0);
    } finally {
      await sc.dispose();
    }
  }, 240_000);

  it('R2: atención externa recibe paquete compatible y la tarifa ausente o vencida no se inventa', async () => {
    const walk = 'R2-atencion-externa-tarifa';
    const sc = await createSensesScenario({ channelUserId: '52d-walk-external' });
    try {
      const repo = new CommerceRepo(sc.env);
      await repo.save(senior);
      await repo.save({ ...senior, id: 'package-junior', category: 'Junior', price_minor: 30000 });

      const external = await walkTurn(
        walk,
        sc,
        'Me atendí en otro centro y quiero retomar terapia individual para mí',
      );
      expect(external.reply).toContain('S/ 450.00');
      expect(external.reply).not.toMatch(/Junior|Senior|S\/ 300/);
      expect(external.quotes).toBe(0);
      expect((await readConversationState(sc.db, sc.conversationId))?.recommendation.externalCare).toBe(true);

      const selection = await walkTurn(walk, sc, 'La primera');
      expect(selection.reply).toContain('prepare la propuesta');
      expect(selection.quotes).toBe(0);

      const confirmation = await walkTurn(walk, sc, 'Sí');
      expect(confirmation.quotes).toBe(1);
      expect(confirmation.payments).toBe(0);
      expect(confirmation.reply).toContain('S/ 450.00');
    } finally {
      await sc.dispose();
    }

    // Escenario aparte: paquete sin tarifa compatible y tarifa vencida.
    const unavailable = await createSensesScenario({ channelUserId: '52d-walk-expired' });
    try {
      const repo = new CommerceRepo(unavailable.env);
      await repo.save({ ...senior, id: 'package-junior', category: 'Junior', price_minor: 30000 });

      const missing = await walkTurn(walk, unavailable, '¿Qué precio tienen los paquetes de terapia individual?');
      expect(missing.reply).not.toMatch(/S\/|Consulta o sesión regular/);
      expect(missing.quotes).toBe(0);
      expect(missing.payments).toBe(0);

      await repo.save({ ...senior, valid_until: Date.now() - 1000 });
      const expired = await walkTurn(walk, unavailable, '¿Qué precio tienen los paquetes de terapia individual?');
      expect(expired.reply).toContain('pendiente de confirmar');
      expect(expired.reply).not.toMatch(/S\/ 450|S\/ 300/);
      expect(expired.quotes).toBe(0);
    } finally {
      await unavailable.dispose();
    }
  }, 240_000);

  it('R3: consulta informativa e interrupciones sin repetir precio, cierre ni alternativa económica', async () => {
    const walk = 'R3-informacion-sin-presion';
    const sc = await createSensesScenario({ channelUserId: '52d-walk-information' });
    try {
      await saveAdvice(sc.db, sc.conversationId, { patientSubject: 'self', visit: 'new' });
      await seedPresentedSeniorQuote(sc);

      const info = await walkTurn(walk, sc, '¿Qué me van a preguntar?', {
        understanding: { intent: 'information' },
        llmReply: 'Podrás conversar con el psicólogo sobre lo que te preocupa.',
      });
      expect(info.reply).toContain('conversar');
      expect(info.reply).not.toMatch(/S\s*\//);
      expect(info.reply).not.toMatch(/menor precio|m[aá]s econ[oó]mic/i);
      expect(info.quotes).toBe(1);
      expect(info.payments).toBe(0);

      const ack = await walkTurn(walk, sc, 'Entiendo');
      expect(ack.reply).not.toMatch(/pago|contrataci[oó]n|confirma/i);
      expect(ack.payments).toBe(0);

      // Interrupción resuelta: retomar el precio no recotiza ni bloquea el importe.
      const price = await walkTurn(walk, sc, '¿cuánto cuesta?', {
        understanding: {
          intent: 'information',
          answeredField: 'none',
          action: { kind: 'none', evidence: 'cuanto cuesta' },
        },
      });
      expect(price.reply).toContain('S/ 90.00');
      expect(price.quotes).toBe(1);
      expect(price.payments).toBe(0);

      // Un "sí" suelto no acepta la propuesta ni crea un pago.
      const looseYes = await walkTurn(walk, sc, 'sí', {
        understanding: { intent: 'answer' },
        llmReply: '¿Te gustaría que te comparta los detalles de la sesión?',
      });
      expect(looseYes.payments).toBe(0);
      expect(looseYes.reply).not.toMatch(/Yape|titular/i);
    } finally {
      await sc.dispose();
    }
  }, 240_000);

  it('R4: continuador sin historial elige sesión o llamada sin duplicar tickets ni pagos', async () => {
    const walk = 'R4-continuador';
    const returning = 'Ya me atendí en SENSES y quiero retomar para mí';
    const sc = await createSensesScenario({ channelUserId: '52d-walk-continuation' });
    try {
      const initial = await walkTurn(walk, sc, returning);
      expect(initial.reply).toMatch(/volver a SENSES[\s\S]*Sesión regular[\s\S]*S\/ 90\.00[\s\S]*llamada/i);
      expect(initial.payments).toBe(0);
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
      expect((await readConversationState(sc.db, sc.conversationId))?.pending?.kind).toBe('continuity_choice');

      const ambiguous = await walkTurn(walk, sc, 'Sí');
      expect(ambiguous.reply).toContain('¿Prefieres');
      expect(ambiguous.payments).toBe(0);

      const session = await walkTurn(walk, sc, 'No quiero una llamada');
      expect(session.reply).toContain('seguir por aquí');
      expect(session.payments).toBe(0);

      const accepted = await walkTurn(walk, sc, 'Sí estoy de acuerdo');
      expect(accepted.payments).toBe(1);
      expect(accepted.reply).toContain('Yape');
      expect(await new TicketsRepo(sc.db).listOpen()).toHaveLength(0);
    } finally {
      await sc.dispose();
    }

    // Cambio de paciente: otro hijo no hereda antecedentes ni la propuesta previa.
    const siblings = await createSensesScenario({ channelUserId: '52d-walk-siblings' });
    try {
      const first = await walkTurn(walk, siblings, 'Quiero terapia para mi hijo', {
        understanding: { intent: 'care_request', facts: { patientSubject: 'hijo' } },
      });
      expect(first.reply).toContain('primera consulta');
      await walkTurn(walk, siblings, 'la primera', {
        understanding: { intent: 'answer', answeredField: 'visit', facts: { visit: 'new' } },
      });
      const before = (await readConversationState(siblings.db, siblings.conversationId))!;
      expect(before.proposal).toBeTruthy();

      const other = await walkTurn(walk, siblings, 'Ahora es para mi otro hijo', {
        understanding: { intent: 'care_request', facts: { patientSubject: 'hijo' } },
      });
      expect(other.reply).toContain('primera consulta');
      expect(other.payments).toBe(0);
      const after = (await readConversationState(siblings.db, siblings.conversationId))!;
      expect(after.patient.id).not.toBe(before.patient.id);
      expect(after.blockedQuoteIds).toContain(before.proposal!.id);
      expect(after.pending?.kind).not.toBe('acceptance');
      expect(await loadCatalogContext(new CommerceRepo(siblings.env), siblings.conversationId)).toBeNull();
    } finally {
      await siblings.dispose();
    }

    // Llamada: solo pide el teléfono faltante y registra una sola solicitud.
    const call = await createSensesScenario({ channelUserId: '52d-walk-call' });
    try {
      await walkTurn(walk, call, returning);
      const selected = await walkTurn(walk, call, 'La llamada');
      expect(selected.reply).toContain('¿a qué número');
      expect(selected.payments).toBe(0);
      expect(await new TicketsRepo(call.db).listOpen()).toHaveLength(0);

      const declined = await walkTurn(walk, call, 'Cancelar la llamada');
      expect(declined.reply).toContain('No solicitaré la llamada');
      expect(await new TicketsRepo(call.db).listOpen()).toHaveLength(0);

      const requestedAgain = await walkTurn(walk, call, 'Quiero una llamada');
      expect(requestedAgain.reply).toContain('¿a qué número');
      const registered = await walkTurn(walk, call, '+51987654321');
      expect(registered.reply).toContain('solicitud quedó registrada');
      expect(registered.reply).not.toMatch(/llamada confirmada|ya envié/);
      expect(registered.payments).toBe(0);

      // Reintento de la misma solicitud: no genera un segundo ticket.
      const repeated = await walkTurn(walk, call, 'Quiero una llamada');
      expect(repeated.reply).toContain('ya está registrada');
      expect(await new TicketsRepo(call.db).listOpen()).toHaveLength(1);

      // Toma del caso por el equipo: el bot no compite en el flujo ordinario.
      const [ticket] = await new TicketsRepo(call.db).listOpen();
      await call.db.run("UPDATE tickets SET status='in_progress' WHERE id=?", [ticket.id]);
      const taken = await walkTurn(walk, call, '¿Cuánto cuesta una consulta?');
      expect(taken.reply).toBe('');
      expect(taken.payments).toBe(0);
    } finally {
      await call.dispose();
    }
  }, 300_000);
});
