import { describe, it, expect } from "vitest";
import {
  SENSES_EVAL_SCENARIOS,
  assertNoDuplicateQuotes,
  assertPaymentOnTurn,
  assertQuoteOnlyFrom,
  turnOf,
  type QuoteObservation,
  type ScenarioRun,
  type TurnObservation,
} from "../../scripts/eval/senses-scenarios";

function quote(id: string, offerId: string, offerVersion = 1): QuoteObservation {
  return { id, offerId, offerVersion, status: "presented" };
}

function turn(index: number, options: Partial<TurnObservation> = {}): TurnObservation {
  return {
    index,
    userText: "hola",
    reply: "",
    payments: 0,
    quotes: [],
    tickets: [],
    pendingKind: null,
    pendingOfferId: null,
    intent: null,
    accepted: [],
    replyRoute: null,
    ...options,
  };
}

function run(turns: TurnObservation[]): ScenarioRun {
  return { turns, finalPendingKind: null, finalOwner: null };
}

describe("batería SENSES", () => {
  it("tiene ids únicos y estables", () => {
    const ids = SENSES_EVAL_SCENARIOS.map(scenario => scenario.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cada escenario declara al menos un assert y turnos no vacíos", () => {
    for (const scenario of SENSES_EVAL_SCENARIOS) {
      expect(scenario.asserts.length, scenario.id).toBeGreaterThan(0);
      expect(scenario.turns.length, scenario.id).toBeGreaterThan(0);
      for (const spec of scenario.turns) {
        expect(turnOf(spec).text.trim().length, `${scenario.id} turno vacío`).toBeGreaterThan(0);
      }
    }
  });

  it("cubre precio/consentimiento en escenarios críticos", () => {
    const critical = SENSES_EVAL_SCENARIOS.filter(scenario => scenario.critical);
    expect(critical.length).toBeGreaterThanOrEqual(5);
    expect(critical.some(scenario => scenario.tags.includes("precio"))).toBe(true);
    expect(critical.some(scenario => scenario.tags.includes("consentimiento"))).toBe(true);
    expect(critical.some(scenario => scenario.tags.includes("handoff"))).toBe(true);
  });

  it("los escenarios de pago explican la rúbrica de disponibilidad", () => {
    for (const scenario of SENSES_EVAL_SCENARIOS) {
      if (!scenario.rubric) continue;
      expect(scenario.rubric.length).toBeGreaterThan(20);
    }
  });

  it("normaliza turnos en texto y objeto", () => {
    expect(turnOf("hola")).toEqual({ text: "hola" });
    expect(turnOf({ text: "hola", llmReply: "ok" })).toEqual({ text: "hola", llmReply: "ok" });
  });
});

describe("asserts deterministas", () => {
  it("detecta dos filas distintas para la misma oferta y versión", () => {
    const result = assertNoDuplicateQuotes()(run([
      turn(0, { quotes: [quote("q1", "consulta-senior", 3)] }),
      turn(1, { quotes: [quote("q1", "consulta-senior", 3), quote("q2", "consulta-senior", 3)] }),
    ]));
    expect(result.ok).toBe(false);
    expect(result.detail).toContain("consulta-senior@3");
  });

  it("reutilizar la misma fila en varios turnos no es duplicado", () => {
    const result = assertNoDuplicateQuotes()(run([
      turn(0, { quotes: [quote("q1", "consulta-senior", 3)] }),
      turn(1, { quotes: [quote("q1", "consulta-senior", 3)] }),
    ]));
    expect(result.ok).toBe(true);
  });

  it("una versión distinta sí es una cotización nueva", () => {
    const result = assertNoDuplicateQuotes()(run([
      turn(0, { quotes: [quote("q1", "consulta-senior", 3)] }),
      turn(1, { quotes: [quote("q2", "consulta-senior", 4)] }),
    ]));
    expect(result.ok).toBe(true);
  });

  it("cuenta un pago nuevo en el turno exacto, no el acumulado", () => {
    const result = assertPaymentOnTurn(1)(run([
      turn(0, { payments: 1 }),
      turn(1, { payments: 2 }),
    ]));
    expect(result.ok).toBe(true);
  });

  it("no confunde un pago anterior con uno nuevo", () => {
    const result = assertPaymentOnTurn(1)(run([
      turn(0, { payments: 1 }),
      turn(1, { payments: 1 }),
    ]));
    expect(result.ok).toBe(false);
  });

  it("la alternativa económica solo se permite desde el turno indicado", () => {
    const early = assertQuoteOnlyFrom("consulta-junior", 8)(run([
      turn(0, { quotes: [quote("q1", "consulta-junior")] }),
    ]));
    expect(early.ok).toBe(false);
    const lateTurns = Array.from({ length: 9 }, (_, index) => turn(index));
    lateTurns[8] = turn(8, { quotes: [quote("q1", "consulta-junior")] });
    expect(assertQuoteOnlyFrom("consulta-junior", 8)(run(lateTurns)).ok).toBe(true);
  });
});
