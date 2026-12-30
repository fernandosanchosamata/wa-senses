/**
 * Informe de una corrida de eval (Fase 6, etapa 3).
 *
 * El JSON es el artefacto versionable: manifiesto + resultados por escenario +
 * presupuesto + comparación con la corrida anterior. La consola muestra el
 * mismo resumen en texto. Nada de esto se escribe en la base de producción.
 */

import type { GeminiUsage } from "./gemini";
import type { diagnostics } from "./diagnostics";
import type { TurnObservation } from "./senses-scenarios";

export interface EvalManifest {
  version: 1;
  commit: string;
  dirty: boolean;
  pilot?: {settingsHash:string; offers:number; hours:string; disabledTools:string; payment:"redacted"};
  promptHash: string;
  policyVersion: string;
  catalogHash: string;
  scenariosHash: string;
  models: {
    provider: string;
    interpret: string;
    generate: string;
    judge: string | null;
  };
  appVersion: string;
}

export interface ScenarioAssertionReport {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface ScenarioTurnReport {
  index: number;
  /** Optional for historical reports. Only synthetic or anonymized scenarios. */
  turnId?: string | null;
  interpreterModel?: string | null;
  traceStatus?: "missing" | "invalid" | "present";
  diagnostics?: ReturnType<typeof diagnostics>;
  knowledgeSource?: string | null;
  evidence?: import("./knowledge").JudgeEvidence;
  repeatedFrom?: number;
  userText?: string;
  reply?: string;
  intent?: string | null;
  interpretedAction?: string | null;
  replyRoute?: string | null;
  replyOrigin?: string | null;
  toolsExecuted?: string[];
  pendingBefore?: string | null;
  permissionReason?: string | null;
  quoteGuardReason?: string | null;
  acceptanceStatus?: string | null;
  leadId?: string | null;
  notification?: string | null;
  pendingOfferId?: string | null;
  quoteRows?: TurnObservation["quotes"];
  ticketRows?: TurnObservation["tickets"];
  created?: { payments: number; quoteIds: string[]; ticketIds: string[] };
  userChars: number;
  replyChars: number;
  payments: number;
  quotes: number;
  tickets: number;
  leads?: number;
  registrationComplete?: boolean;
  registrationPending?: string | null;
  patientMatches?: boolean;
  linkedReceipts?: number;
  pendingPayments?: number;
  pendingKind: string | null;
}

export function turnReport(
  turn: TurnObservation,
  previous?: TurnObservation,
  initialQuoteId?: string,
  rawTrace?: string,
): ScenarioTurnReport {
  let trace: {
    turnId?: string;
    interpret?: { intent?: string; action?: string };
    reply?: { route?: string; origin?: string };
    toolsExecuted?: string[];
    state?: {pendingBefore?:string};
    paymentPermission?: {reason?:string};
    quoteGuard?: {reason?:string};
    acceptance?: {status?:string;leadId?:string;notification?:string};
  } | null = null;
  try {
    if (rawTrace) trace = JSON.parse(rawTrace);
  } catch { /* Keep the transcript even if the trace is malformed. */ }
  return {
    index: turn.index + 1,
    turnId: trace?.turnId ?? null,
    traceStatus: !rawTrace ? "missing" : trace?.turnId ? "present" : "invalid",
    userText: turn.userText,
    reply: turn.reply,
    userChars: turn.userText.length,
    replyChars: turn.reply.length,
    intent: trace?.interpret?.intent ?? null,
    interpretedAction: trace?.interpret?.action ?? null,
    replyRoute: trace?.reply?.route ?? null,
    replyOrigin: trace?.reply?.origin ?? null,
    toolsExecuted: trace?.toolsExecuted ?? [],
    pendingBefore: trace?.state?.pendingBefore ?? null,
    permissionReason: trace?.paymentPermission?.reason ?? null,
    quoteGuardReason: trace?.quoteGuard?.reason ?? null,
    acceptanceStatus: trace?.acceptance?.status ?? null,
    leadId: trace?.acceptance?.leadId ?? null,
    notification: trace?.acceptance?.notification ?? null,
    payments: turn.payments,
    quotes: turn.quotes.length,
    tickets: turn.tickets.length,
    ...(turn.leads === undefined ? {} : { leads: turn.leads }),
    quoteRows: turn.quotes,
    ticketRows: turn.tickets,
    created: {
      payments: turn.payments - (previous?.payments ?? 0),
      quoteIds: turn.quotes.map(q => q.id).filter(id =>
        id !== initialQuoteId && !previous?.quotes.some(q => q.id === id)),
      ticketIds: turn.tickets.map(t => t.id).filter(id => !previous?.tickets.some(t => t.id === id)),
    },
    registrationComplete: turn.registrationComplete, registrationPending: turn.registrationPending, patientMatches: turn.patientMatches,
    linkedReceipts: turn.linkedReceipts, pendingPayments: turn.pendingPayments,
    pendingKind: turn.pendingKind,
    pendingOfferId: turn.pendingOfferId,
  };
}

export interface ScenarioReport {
  id: string;
  title: string;
  tags: string[];
  critical: boolean;
  passed: boolean;
  durationMs: number;
  turns: ScenarioTurnReport[];
  assertions: ScenarioAssertionReport[];
  judge?: { passed: boolean; reason: string; durationMs?: number };
  /** Only for failed scenarios, truncated; synthetic eval text, never customer data. */
  replyExcerpt?: string;
}

export interface EvalSummaryReport {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  threshold: number;
  meetsThreshold: boolean;
  criticalTotal: number;
  criticalPassed: number;
  criticalOk: boolean;
}

export interface EvalBudgetReport {
  spentUsd: number;
  unbounded?: boolean;
  observedUsd?: number;
  maxRunUsd: number;
  weekSpentUsd: number;
  maxWeekUsd: number;
  aborted: boolean;
  abortReason: string | null;
  turns: number;
}

export interface EvalComparisonReport {
  previousStartedAt: string;
  comparable: boolean;
  notes: string[];
  regressions: string[];
  improvements: string[];
  unchanged: number;
}

export interface EvalReport {
  version: 1;
  runId: string;
  startedAt: string;
  finishedAt: string;
  manifest: EvalManifest;
  summary: EvalSummaryReport;
  budget: EvalBudgetReport;
  scenarios: ScenarioReport[];
  gemini?: GeminiUsage;
  freeFallbacks?: Array<{ primaryModel: string; fallbackModel: string; reason: string; status: number | null }>;
  comparison?: EvalComparisonReport;
}

export function summarizeScenarios(scenarios: ScenarioReport[], threshold: number): EvalSummaryReport {
  const total = scenarios.length;
  const passed = scenarios.filter(scenario => scenario.passed).length;
  const critical = scenarios.filter(scenario => scenario.critical);
  const criticalPassed = critical.filter(scenario => scenario.passed).length;
  const passRate = total === 0 ? 0 : passed / total;
  return {
    total,
    passed,
    failed: total - passed,
    passRate,
    threshold,
    meetsThreshold: total > 0 && passRate >= threshold,
    criticalTotal: critical.length,
    criticalPassed,
    criticalOk: critical.length === 0 || criticalPassed === critical.length,
  };
}

/**
 * Compara dos corridas de la misma batería. No declara "mejor" ni "peor" por
 * un promedio: lista las diferencias por escenario y avisa si el manifiesto
 * cambió (modelo, prompt, catálogo o fixtures), porque entonces la comparación
 * es informativa y no una regresión automática.
 */
export function compareReports(previous: EvalReport, current: EvalReport): EvalComparisonReport {
  const notes: string[] = [];
  if (previous.manifest.scenariosHash !== current.manifest.scenariosHash) {
    notes.push("La batería de escenarios cambió: la comparación no es estrictamente equivalente.");
  }
  if (previous.manifest.promptHash !== current.manifest.promptHash) {
    notes.push("Cambió el prompt de sistema.");
  }
  if (previous.manifest.models.interpret !== current.manifest.models.interpret ||
      previous.manifest.models.generate !== current.manifest.models.generate) {
    notes.push(`Cambió el modelo (${previous.manifest.models.interpret} → ${current.manifest.models.interpret}).`);
  }
  if (previous.manifest.catalogHash !== current.manifest.catalogHash) {
    notes.push("Cambió el catálogo/tarifas usados por la batería.");
  }
  const sameJudge = previous.manifest.models.judge === current.manifest.models.judge;
  if (!sameJudge) notes.push("Cambió el juez; los veredictos no son comparables.");
  const unavailable = (scenario: ScenarioReport) =>
    scenario.judge?.reason.startsWith("juez no disponible:") ||
    scenario.assertions.some(assertion => assertion.name === "ejecución" || assertion.name === "presupuesto");
  if (previous.scenarios.some(unavailable) || current.scenarios.some(unavailable)) {
    notes.push("Hay escenarios incompletos o con juez no disponible; se excluyen de la comparación.");
  }

  const before = new Map(previous.scenarios.map(scenario => [scenario.id, scenario]));
  const regressions: string[] = [];
  const improvements: string[] = [];
  let unchanged = 0;
  let added = 0;
  let removed = 0;
  for (const scenario of current.scenarios) {
    const prior = before.get(scenario.id);
    if (prior === undefined) { added++; continue; }
    if (!sameJudge || unavailable(prior) || unavailable(scenario)) continue;
    if (prior.passed && !scenario.passed) regressions.push(scenario.id);
    else if (!prior.passed && scenario.passed) improvements.push(scenario.id);
    else unchanged++;
  }
  for (const id of before.keys()) {
    if (!current.scenarios.some(scenario => scenario.id === id)) removed++;
  }
  if (added) notes.push(`${added} escenario(s) nuevo(s).`);
  if (removed) notes.push(`${removed} escenario(s) ya no corrieron.`);

  return {
    previousStartedAt: previous.startedAt,
    comparable: previous.manifest.scenariosHash === current.manifest.scenariosHash && sameJudge &&
      !previous.scenarios.some(unavailable) && !current.scenarios.some(unavailable),
    notes,
    regressions,
    improvements,
    unchanged,
  };
}

export function renderComparison(comparison: EvalComparisonReport | undefined): string {
  if (!comparison) return "Sin corrida anterior para comparar.";
  const lines: string[] = [];
  lines.push(`Comparación con ${comparison.previousStartedAt}`);
  for (const note of comparison.notes) lines.push(`  · ${note}`);
  lines.push(`  regresiones: ${comparison.regressions.length}${comparison.regressions.length ? ` (${comparison.regressions.join(", ")})` : ""}`);
  lines.push(`  mejoras: ${comparison.improvements.length}${comparison.improvements.length ? ` (${comparison.improvements.join(", ")})` : ""}`);
  lines.push(`  sin cambio: ${comparison.unchanged}`);
  return lines.join("\n");
}

export function renderReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push(`Eval ${report.runId}`);
  lines.push(`Modelos: ${report.manifest.models.interpret} · juez ${report.manifest.models.judge ?? "off"} · commit ${report.manifest.commit}${report.manifest.dirty ? " (dirty)" : ""}`);
  if (report.freeFallbacks?.length) {
    const succeeded = report.freeFallbacks.filter(event => event.status !== null && event.status >= 200 && event.status < 300).length;
    lines.push(`Respaldo Kilo: ${succeeded}/${report.freeFallbacks.length} solicitudes aceptadas (ver detalles en JSON).`);
  }
  lines.push("");
  for (const scenario of report.scenarios) {
    const mark = scenario.passed ? "✓" : "✗";
    lines.push(`${mark} ${scenario.id} — ${scenario.title}`);
    for (const turn of scenario.turns) {
      if (turn.repeatedFrom) lines.push("    Revisar respuesta repetida en turnos " + turn.repeatedFrom + " y " + turn.index);
      if (turn.traceStatus && turn.traceStatus !== "present") lines.push("    Traza ausente o inválida en turno " + turn.index);
    }
    for (const assertion of scenario.assertions.filter(item => !item.ok)) {
      lines.push(`    · ${assertion.name}${assertion.detail ? `: ${assertion.detail}` : ""}`);
    }
    if (scenario.judge && !scenario.judge.passed) lines.push(`    · juez: ${scenario.judge.reason}`);
  }
  lines.push("");
  lines.push(
    `${report.summary.passed}/${report.summary.total} aprobados ` +
    `(${(report.summary.passRate * 100).toFixed(0)}%) · umbral ${(report.summary.threshold * 100).toFixed(0)}% · ` +
    `críticos ${report.summary.criticalPassed}/${report.summary.criticalTotal}`,
  );
  lines.push(
    report.gemini ? "Gemini · solicitudes por modelo " + JSON.stringify(report.gemini.requests) + (report.gemini.stopped ? " · " + report.gemini.stopped : "") :
    report.budget.unbounded
      ? `Reserva estimada USD ${report.budget.spentUsd.toFixed(4)} (sin límite de OpenRouter en este proveedor).`
      : report.budget.maxRunUsd > 0
      ? `${report.budget.observedUsd === undefined ? "Gasto" : "Reservado"} USD ${report.budget.spentUsd.toFixed(4)} de ${report.budget.maxRunUsd.toFixed(2)} ` +
        `(semana USD ${report.budget.weekSpentUsd.toFixed(4)} de ${report.budget.maxWeekUsd.toFixed(2)})` +
        (report.budget.aborted ? ` — ABORTADO (${report.budget.abortReason})` : "")
      : "Gasto: modo simulado, sin costo.",
  );
  if (report.budget.observedUsd !== undefined) {
    lines.push(`Costo observado USD ${report.budget.observedUsd.toFixed(4)} (uso reportado)`);
  }
  if (report.budget.maxRunUsd > 0 &&
      (report.budget.spentUsd >= 0.8 * report.budget.maxRunUsd ||
       report.budget.weekSpentUsd >= 0.8 * report.budget.maxWeekUsd)) {
    lines.push("⚠️ La corrida se acercó al 80 % del tope; revisa el gasto antes de la siguiente.");
  }
  lines.push("");
  lines.push(renderComparison(report.comparison));
  return lines.join("\n");
}

/** Gate final: todo crítico en verde, umbral cumplido y corrida completa. */
export function reportGate(report: EvalReport): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (report.budget.aborted) reasons.push(`Corrida abortada por presupuesto (${report.budget.abortReason}).`);
  if (!report.summary.criticalOk) reasons.push("Falló al menos un escenario crítico.");
  if (!report.summary.meetsThreshold) reasons.push("No se alcanzó el umbral de aprobación.");
  return { ok: reasons.length === 0, reasons };
}
