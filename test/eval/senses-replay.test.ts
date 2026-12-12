/**
 * Replay anonimizado del incidente de SENSES (12 turnos).
 *
 * Ejecuta la orquestación real de `SupportAgent.processBuffer()` con:
 * - D1 local aislado (Miniflare), catálogo y ajustes de prueba,
 * - interpretación por turno declarada en el fixture,
 * - adaptador de salida capturado en memoria (nunca un canal real),
 * - LLM simulado solo en el turno informativo.
 *
 * Los turnos 4, 5-6 y 8 documentan defectos conocidos de la Fase 1. Sus
 * comprobaciones usan `it.fails`: la suite queda verde solo mientras el defecto
 * exista. Al corregirlo, la prueba empieza a fallar y obliga a actualizarla.
 *
 * Para volcar la conversación capturada a un archivo (por ejemplo, para el
 * informe de la fase): SENSES_REPLAY_OUT=ruta.json pnpm exec vitest run test/eval/senses-replay.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  createSensesScenario,
  runScenarioTurn,
  type SensesScenario,
} from "../helpers/sensesScenario";
import { explicitPriceConcern, observeAdvice } from "../../src/commerce/advice";
import { contextualPaymentRequest } from "../../src/commerce/acceptance";
import { ConversationsRepo } from "../../src/db/conversations";
import type { ConversationUnderstanding } from "../../src/commerce/understanding";

interface FixtureTurn {
  turn: number;
  user: string;
  understanding: Record<string, unknown>;
  llmReply?: string;
  knowledge?: unknown;
  expect: {
    kind: string;
    contains?: string[];
    excludes?: string[];
    noNewPayment?: boolean;
    newPayment?: boolean;
    notRepeatPrevious?: boolean;
    explainsServiceBeforePrice?: boolean;
    noUnsolicitedAlternative?: boolean;
  };
}

interface Fixture {
  turns: FixtureTurn[];
  negativeCases: Array<{ id: string; text: string; economicAlternative: boolean; note: string }>;
}

const fixture = JSON.parse(
  readFileSync(path.join(process.cwd(), "test", "fixtures", "senses-incident-replay.json"), "utf8"),
) as Fixture;

interface CapturedTurn {
  turn: number;
  user: string;
  reply: string;
  payments: number;
  quotes: number;
  llmCalled: boolean;
  assistantToolCalls: unknown[];
}

let scenario: SensesScenario;
const captured: CapturedTurn[] = [];

beforeAll(async () => {
  scenario = await createSensesScenario();
  for (const turn of fixture.turns) {
    const result = await runScenarioTurn(scenario, turn.user, {
      understanding: turn.understanding as never,
      llmReply: turn.llmReply,
      knowledge: turn.knowledge,
    });
    captured.push({
      turn: turn.turn,
      user: turn.user,
      reply: result.reply,
      payments: result.payments,
      quotes: result.quotes,
      llmCalled: result.llmCalled,
      assistantToolCalls: result.assistantToolCalls,
    });
  }
  const dump = process.env.SENSES_REPLAY_OUT;
  if (dump) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(dump, JSON.stringify(captured, null, 2));
  }
}, 180_000);

afterAll(async () => {
  await scenario?.dispose();
});

const turn = (n: number) => captured[n - 1];
const lowerPrice = /menor precio|m[aá]s econ[oó]mic|opci[oó]n econ[oó]mica|S\/\s*80/i;
const serviceExplanation = /conversar|orientaci[oó]n|sirve|finalidad/i;

describe("Replay del incidente SENSES — reglas y estado", () => {
  it("recorre los 12 turnos y conserva los controles de pago y cita", () => {
    expect(captured).toHaveLength(fixture.turns.length);

    // El turno 1 usa la bienvenida fija.
    expect(turn(1).reply).toContain("Bienvenido");
    // Los turnos 2 y 3 preguntan destinatario y primera atención.
    expect(turn(2).reply).toContain("atención sería para ti");
    expect(turn(3).reply).toContain("primera consulta");

    // El turno 4 presenta los importes del catálogo, sin alternativas.
    expect(turn(4).reply).toContain("S/ 90.00");
    expect(turn(4).reply).toContain("S/ 50.00");
    expect(turn(4).reply).toContain("S/ 40.00");
    expect(turn(4).reply).not.toMatch(lowerPrice);

    // Ningún "sí" anterior a la aceptación crea un pago.
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(turn(n).payments, `turno ${n} no debe crear pago`).toBe(0);
    }

    // La alternativa económica aparece solo tras la solicitud explícita.
    expect(turn(9).reply).toContain("S/ 80.00");
    expect(turn(9).reply).toContain("S/ 8.00");
    expect(turn(9).reply).toContain("S/ 72.00");
    expect(turn(9).payments).toBe(0);

    // La aceptación explícita entrega instrucciones, pero deja el pago pendiente.
    expect(turn(10).reply).toContain("Yape");
    expect(turn(10).reply).toContain("apellido");
    expect(turn(10).payments).toBe(1);
    expect(turn(10).reply.toLowerCase()).not.toContain("pago verificado");
    expect(turn(10).reply.toLowerCase()).not.toContain("cita confirmada");

    // El registro continúa sin repetir nombre y termina sin confirmar cita.
    expect(turn(11).reply).toContain("WhatsApp");
    expect(turn(12).reply).toMatch(/datos quedaron completos/i);
    expect(turn(12).reply).toContain("comprobante");
    expect(turn(12).reply.toLowerCase()).not.toContain("pago verificado");
    expect(turn(12).reply.toLowerCase()).not.toContain("cita confirmada");
    expect(turn(12).payments).toBe(1);

    // Las dudas concretas se responden; no se repite la pregunta de aclaración.
    expect(turn(5).llmCalled).toBe(true);
    expect(turn(5).reply).not.toContain("¿Qué te gustaría aclarar?");
    expect(turn(5).reply).toMatch(serviceExplanation);
    expect(turn(6).llmCalled).toBe(true);
    expect(turn(6).reply).not.toBe(turn(5).reply);
    expect(turn(6).reply).toMatch(/conversar|pregunt|orientaci[oó]n/i);

    // Un «si» ambiguo no desbloquea la alternativa económica.
    expect(turn(8).llmCalled).toBe(true);
    expect(turn(8).reply).not.toMatch(lowerPrice);
    expect(turn(8).quotes).toBe(turn(7).quotes);

    // El turno informativo usa conocimiento y no vuelve a cotizar.
    expect(turn(7).llmCalled).toBe(true);
    expect(turn(7).reply).toContain("cuestionario");
    expect(turn(7).reply).not.toContain("reserva del espacio");
    expect(turn(7).quotes).toBe(turn(6).quotes);
  });

  it("las variaciones negativas no activan una alternativa económica", () => {
    for (const testCase of fixture.negativeCases) {
      if (!testCase.text) continue;
      expect(explicitPriceConcern(testCase.text), testCase.id).toBe(
        testCase.economicAlternative,
      );
    }
    // El silencio no contiene ninguna señal de precio.
    expect(explicitPriceConcern("")).toBe(false);
    expect(explicitPriceConcern("   ")).toBe(false);
  });

  it("«No me parece caro» y «lo pensaré» no cambian la tarifa ni activan junior", async () => {
    const conversations = new ConversationsRepo(scenario.db);
    const noCaro = await conversations.getOrCreate("zernio", "neg-no-caro", "Negativo");
    const stateNoCaro = await observeAdvice(scenario.db, noCaro.id, "No me parece caro");
    expect(stateNoCaro.priceConcern).toBeUndefined();
    expect(stateNoCaro.juniorRequested).toBeUndefined();

    const willThink = await conversations.getOrCreate("zernio", "neg-pensare", "Negativo");
    const stateWillThink = await observeAdvice(scenario.db, willThink.id, "Lo pensaré");
    expect(stateWillThink.priceConcern).toBe("undecided");
    expect(stateWillThink.juniorRequested).toBeUndefined();
  });

  it("«¿Hay algo más económico?» sí permite consultar la alternativa", async () => {
    const conversations = new ConversationsRepo(scenario.db);
    const lower = await conversations.getOrCreate("zernio", "neg-economico", "Negativo");
    const state = await observeAdvice(scenario.db, lower.id, "¿Hay algo más económico?");
    expect(state.priceConcern).toBe("explicit");
    expect(state.juniorRequested).toBe(true);
    expect(state.specializationRequested).toBe(false);
  });

  it("un «sí» a otra pregunta no autoriza el pago de una propuesta", () => {
    const informationYes = {
      messageId: "m-yes-info",
      intent: "answer",
      answeredField: "none",
      pendingQuestion: null,
      clarification: null,
      action: { kind: "none", targetId: null, query: null, evidence: "si", confidence: "high" },
      facts: {},
    } as ConversationUnderstanding;
    expect(contextualPaymentRequest(informationYes, "m-yes-info", "quote-1")).toBe(false);

    const recipientYes = {
      ...informationYes,
      messageId: "m-yes-recipient",
      answeredField: "recipient",
    } as ConversationUnderstanding;
    expect(contextualPaymentRequest(recipientYes, "m-yes-recipient", "quote-1")).toBe(false);

    const phoneYes = {
      ...informationYes,
      messageId: "m-yes-phone",
      answeredField: "contact",
    } as ConversationUnderstanding;
    expect(contextualPaymentRequest(phoneYes, "m-yes-phone", "quote-1")).toBe(false);

    const acceptance = {
      ...informationYes,
      messageId: "m-accept",
      action: {
        kind: "request_payment",
        targetId: "quote-1",
        query: null,
        evidence: "esta bien ese",
        confidence: "high",
      },
    } as ConversationUnderstanding;
    expect(contextualPaymentRequest(acceptance, "m-accept", "quote-1")).toBe(true);
    // Evidencia de otro mensaje o de otra cotización no autoriza nada.
    expect(contextualPaymentRequest(acceptance, "m-other", "quote-1")).toBe(false);
    expect(contextualPaymentRequest(acceptance, "m-accept", "quote-2")).toBe(false);
  });
});

describe("Replay del incidente SENSES — bucle de dudas", () => {
  it(
    "pide aclarar una duda genérica una sola vez y después responde",
    async () => {
      const sc = await createSensesScenario({ channelUserId: "duda-loop" });
      try {
        const first = await runScenarioTurn(sc, "Tengo una duda", {
          understanding: {
            intent: "answer",
            answeredField: "doubts",
            action: { kind: "ask_doubt" },
          },
        });
        expect(first.reply).toContain("¿Qué te gustaría aclarar?");

        const second = await runScenarioTurn(sc, "Si", {
          understanding: {
            intent: "answer",
            answeredField: "doubts",
            action: { kind: "ask_doubt" },
          },
          llmReply: "Claro, dime qué te gustaría saber sobre la sesión.",
        });
        expect(second.reply).not.toContain("¿Qué te gustaría aclarar?");
        expect(second.llmCalled).toBe(true);
      } finally {
        await sc.dispose();
      }
    },
    120_000,
  );
});

describe("Replay del incidente SENSES — respuestas cortas sin intérprete", () => {
  it(
    "un «si» en la pregunta de destinatario no repite la misma pregunta",
    async () => {
      const sc = await createSensesScenario({ channelUserId: "recipient-loop" });
      try {
        await runScenarioTurn(sc, "hola");
        const askRecipient = await runScenarioTurn(sc, "quiero consulta para depresion");
        expect(askRecipient.reply).toContain("atención sería para ti");

        // Sin interpretación disponible: el mock devuelve solo el estado, como
        // ocurre cuando el proveedor del cerebro falla. La respuesta corta debe
        // seguir avanzando y no repetir la pregunta.
        const yes = await runScenarioTurn(sc, "si");
        expect(yes.reply).not.toContain("atención sería para ti");
        expect(yes.reply).toContain("primera consulta");

        const visit = await runScenarioTurn(sc, "es la primera vez");
        expect(visit.reply).toContain("S/ 90.00");
        expect(visit.reply).toMatch(/conversar|orientaci[oó]n/i);
      } finally {
        await sc.dispose();
      }
    },
    180_000,
  );

  it(
    "un «siii» mal escrito también avanza sin repetir la pregunta",
    async () => {
      const sc = await createSensesScenario({ channelUserId: "recipient-typo" });
      try {
        await runScenarioTurn(sc, "hola");
        const askRecipient = await runScenarioTurn(sc, "quiero consulta para depresion");
        expect(askRecipient.reply).toContain("atención sería para ti");

        const yes = await runScenarioTurn(sc, "siii");
        expect(yes.reply).not.toContain("atención sería para ti");
        expect(yes.reply).toContain("primera consulta");
      } finally {
        await sc.dispose();
      }
    },
    180_000,
  );
});

describe("Replay de la conversación del 10 de diciembre — paciente y precio", () => {
  it(
    "identifica al hijo desde el primer mensaje, personaliza la cotización y repite el precio",
    async () => {
      const sc = await createSensesScenario({ channelUserId: "phase-5-1-replay" });
      try {
        const welcome = await runScenarioTurn(sc, "hola");
        expect(welcome.reply).toContain("Bienvenido");

        const first = await runScenarioTurn(
          sc,
          "soy pedro, mi hijo tiene problemas en el colegio y no sé a dónde llevarlo",
          {
            understanding: {
              intent: "care_request",
              answeredField: "none",
              facts: { patientSubject: "hijo", relationship: "hijo", contactGivenName: "Pedro" },
            },
          },
        );
        expect(first.reply).toContain("Tu hijo ya ha recibido atención");
        expect(first.reply).not.toContain("atención sería para ti");

        const visit = await runScenarioTurn(sc, "la primera consulta", {
          understanding: {
            intent: "answer",
            answeredField: "visit",
            facts: { visit: "new" },
          },
        });
        expect(visit.reply).toContain("S/ 90.00");
        expect(visit.reply).toContain("la primera atención de tu hijo");
        expect(visit.reply).toContain("lo que le preocupa a tu hijo");
        expect(visit.reply).not.toContain("tu primera atención");
        expect(visit.reply).not.toContain("lo que te preocupa");
        expect(visit.quotes).toBe(1);

        const price = await runScenarioTurn(sc, "sí, ¿cuánto cuesta?", {
          understanding: {
            intent: "information",
            answeredField: "none",
            action: { kind: "none", evidence: "cuanto cuesta" },
          },
        });
        expect(price.reply).toContain("S/ 90.00");
        expect(price.reply).toContain("S/ 50.00");
        expect(price.reply).toContain("S/ 40.00");
        expect(price.reply).not.toContain("Necesito consultar o confirmar la tarifa vigente");
        expect(price.quotes).toBe(1);
        expect(price.payments).toBe(0);
      } finally {
        await sc.dispose();
      }
    },
    180_000,
  );
});

describe("Replay del incidente SENSES — claridad y tono", () => {
  it("turno 4 explica el servicio antes de presentar el precio", () => {
    const reply = turn(4).reply;
    // Debe decir qué es la sesión y para qué sirve antes de los importes.
    expect(reply).toMatch(serviceExplanation);
    const firstAmount = reply.search(/S\s*\/\s*\d/);
    const explanation = reply.search(serviceExplanation);
    expect(explanation).toBeGreaterThanOrEqual(0);
    expect(explanation).toBeLessThan(firstAmount);
    // Sin categorías internas ni promesas sobre el profesional.
    expect(reply).not.toMatch(/\b(?:junior|senior|m[aá]ster)\b/i);
  });
});
