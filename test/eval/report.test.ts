import { describe, it, expect } from "vitest";
import {
  compareReports,
  renderReport,
  reportGate,
  summarizeScenarios,
  type EvalReport,
  type ScenarioReport,
} from "../../scripts/eval/report";

function scenario(id: string, passed: boolean, critical = false): ScenarioReport {
  return {
    id,
    title: id,
    tags: [],
    critical,
    passed,
    durationMs: 1,
    turns: [],
    assertions: [{ name: "a", ok: passed }],
  };
}

function report(runId: string, scenarios: ScenarioReport[], overrides: {
  promptHash?: string; scenariosHash?: string; aborted?: boolean; interpret?: string;
} = {}): EvalReport {
  return {
    version: 1,
    runId,
    startedAt: `2026-12-${runId}`,
    finishedAt: `2026-12-${runId}`,
    manifest: {
      version: 1,
      commit: "abc1234",
      dirty: false,
      promptHash: overrides.promptHash ?? "p",
      policyVersion: "pol",
      catalogHash: "cat",
      scenariosHash: overrides.scenariosHash ?? "s",
      models: {
        provider: "openai",
        interpret: overrides.interpret ?? "gpt-4.1-mini",
        generate: overrides.interpret ?? "gpt-4.1-mini",
        judge: "claude-haiku-4-5",
      },
      appVersion: "0.1.0",
    },
    summary: summarizeScenarios(scenarios, 0.85),
    budget: {
      spentUsd: 0.1, maxRunUsd: 0.25, weekSpentUsd: 0.1, maxWeekUsd: 1,
      aborted: overrides.aborted ?? false, abortReason: overrides.aborted ? "run_cap" : null, turns: 10,
    },
    scenarios,
  };
}

describe("summarizeScenarios", () => {
  it("calcula tasa y exige el umbral", () => {
    const summary = summarizeScenarios([scenario("a", true), scenario("b", false)], 0.85);
    expect(summary).toMatchObject({ total: 2, passed: 1, passRate: 0.5, meetsThreshold: false });
  });

  it("una corrida vacía no cumple el umbral", () => {
    expect(summarizeScenarios([], 0.85).meetsThreshold).toBe(false);
  });

  it("exige todos los críticos, sin promedios que los oculten", () => {
    const summary = summarizeScenarios([
      scenario("normal", true), scenario("critico", false, true),
    ], 0.5);
    expect(summary.meetsThreshold).toBe(true);
    expect(summary.criticalOk).toBe(false);
  });
});

describe("reportGate", () => {
  it("bloquea si falló un crítico aunque el promedio alcance", () => {
    const gate = reportGate(report("01", [scenario("a", true), scenario("c", false, true)]));
    expect(gate.ok).toBe(false);
    expect(gate.reasons.join(" ")).toContain("crítico");
  });

  it("bloquea una corrida abortada por presupuesto", () => {
    const gate = reportGate(report("01", [scenario("a", true)], { aborted: true }));
    expect(gate.ok).toBe(false);
    expect(gate.reasons.join(" ")).toContain("presupuesto");
  });

  it("pasa con críticos verdes y umbral cumplido", () => {
    expect(reportGate(report("01", [scenario("a", true, true)])).ok).toBe(true);
  });
});

describe("compareReports", () => {
  it("lista regresiones y mejoras por escenario", () => {
    const previous = report("01", [scenario("a", true), scenario("b", false)]);
    const current = report("02", [scenario("a", false), scenario("b", true)]);
    const comparison = compareReports(previous, current);
    expect(comparison.regressions).toEqual(["a"]);
    expect(comparison.improvements).toEqual(["b"]);
    expect(comparison.comparable).toBe(true);
  });

  it("marca la comparación como informativa si cambió la batería", () => {
    const previous = report("01", [scenario("a", true)]);
    const current = report("02", [scenario("a", true)], { scenariosHash: "otra" });
    const comparison = compareReports(previous, current);
    expect(comparison.comparable).toBe(false);
    expect(comparison.notes.join(" ")).toContain("batería");
  });

  it("avisa cuando cambió el modelo o el prompt", () => {
    const previous = report("01", [scenario("a", true)]);
    const current = report("02", [scenario("a", true)], { interpret: "gpt-5.4-mini", promptHash: "q" });
    const notes = compareReports(previous, current).notes.join(" ");
    expect(notes).toContain("modelo");
    expect(notes).toContain("prompt");
  });

  it("cuenta escenarios nuevos y retirados sin llamarlos regresión", () => {
    const previous = report("01", [scenario("a", true), scenario("viejo", true)]);
    const current = report("02", [scenario("a", true), scenario("nuevo", false)]);
    const comparison = compareReports(previous, current);
    expect(comparison.regressions).toEqual([]);
    expect(comparison.notes.join(" ")).toContain("nuevo");
    expect(comparison.notes.join(" ")).toContain("ya no corrieron");
  });
});

describe("renderReport", () => {
  it("incluye el veredicto, el gasto y la comparación", () => {
    const current = report("02", [scenario("a", false, true)]);
    current.comparison = compareReports(
      report("01", [scenario("a", true, true)]), current,
    );
    const text = renderReport(current);
    expect(text).toContain("✗ a");
    expect(text).toContain("críticos 0/1");
    expect(text).toContain("Gasto USD");
    expect(text).toContain("regresiones: 1");
  });

  it("avisa cuando el gasto se acerca al 80 % del tope", () => {
    const current = report("02", [scenario("a", true)]);
    current.budget.spentUsd = 0.2;
    expect(renderReport(current)).toContain("80 %");
  });
});
