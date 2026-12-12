import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { costOfUsageConservative } from "../../src/pricing";
import {
  SCRIPTED_REPLY,
  SENSES_EVAL_SCENARIOS,
  turnOf,
  type EvalScenario,
  type ScenarioRun,
  type TurnObservation,
} from "./senses-scenarios";
import {
  createSensesScenario,
  runScenarioTurn,
  seedPresentedSeniorQuote,
  SENSES_OFFERS,
} from "../../test/helpers/sensesScenario";
import { saveAdvice } from "../../src/commerce/advice";
import {
  EvalBudget,
  capsFromEnv,
  readLedger,
  writeLedger,
  type BudgetEntry,
} from "./budget";
import { buildManifest } from "./manifest";
import { budgetFetch } from "./budget-fetch";
import {
  compareReports,
  reportGate,
  summarizeScenarios,
  type EvalReport,
  type ScenarioReport,
  type ScenarioTurnReport,
} from "./report";
import {
  judgeConfigured,
  judgeConversation,
  judgeModeFromEnv,
  judgeModelId,
  type JudgeMode,
} from "./judge";

/**
 * Runner en proceso del eval (Fase 6, etapa 3).
 *
 * Corre la orquestación REAL (`SupportAgent.processBuffer()`) sobre un D1
 * aislado y captura la respuesta en memoria: ningún canal productivo recibe
 * nada. Dos modos:
 *
 *  - `critical`: intérprete y modelo simulados por turno. Sin red, sin gasto.
 *  - `live`: intérprete y modelo reales (claves del entorno de pruebas) y tope
 *    duro de gasto. Sin topes válidos, no corre.
 *
 * La misma batería, los mismos asserts y el mismo reporte en ambos modos.
 */

export type EvalMode = "critical" | "live";

export interface RunBatchOptions {
  mode: EvalMode;
  scenarios?: EvalScenario[];
  outputDir?: string;
  now?: number;
  runId?: string;
  threshold?: number;
  env?: Record<string, string | undefined>;
  /** Injected for tests; defaults to `judgeConversation`. */
  judge?: typeof judgeConversation;
}

export interface RunBatchResult {
  report: EvalReport;
  gate: { ok: boolean; reasons: string[] };
  reportPath: string;
}

export const DEFAULT_OUTPUT_DIR = "eval-results";
export const DEFAULT_THRESHOLD = 0.85;

function runIdOf(date: Date): string {
  return date.toISOString().replace(/[:.]/g, "-");
}

function modelsFor(
  mode: EvalMode,
  env: Record<string, string | undefined>,
  judgeMode: JudgeMode,
) {
  if (mode === "critical") {
    return { provider: "simulated", interpret: "simulated", generate: "simulated", judge: null };
  }
  const provider = env.EVAL_MODEL ? "openai" : env.LLM_PROVIDER ??
    (!env.ANTHROPIC_API_KEY && env.OPENAI_API_KEY ? "openai" : "anthropic");
  const fast = provider === "openai"
    ? env.EVAL_MODEL ?? env.OPENAI_MODEL_FAST ?? "gpt-4o-mini"
    : env.ANTHROPIC_MODEL_FAST ?? "claude-haiku-4-5-20251001";
  const strong = provider === "openai"
    ? env.EVAL_MODEL ?? env.OPENAI_MODEL_SMART ?? "gpt-4o"
    : env.ANTHROPIC_MODEL_SMART ?? "claude-sonnet-4-5-20250929";
  const judgeActive = judgeConfigured(judgeMode, env);
  return {
    provider,
    interpret: fast,
    generate: strong,
    judge: !judgeActive ? null : judgeModelId(judgeMode === "strong" ? "strong" : "haiku"),
  };
}

function turnReport(turn: TurnObservation): ScenarioTurnReport {
  return {
    index: turn.index + 1,
    userChars: turn.userText.length,
    replyChars: turn.reply.length,
    payments: turn.payments,
    quotes: turn.quotes.length,
    tickets: turn.tickets.length,
    pendingKind: turn.pendingKind,
  };
}

async function runScenario(input: {
  scenario: EvalScenario;
  mode: EvalMode;
  budget: EvalBudget | null;
  observed: EvalBudget | null;
  judgeMode: JudgeMode;
  judge: typeof judgeConversation;
  env: Record<string, string | undefined>;
}): Promise<ScenarioReport> {
  const { scenario, mode, budget, observed } = input;
  const started = Date.now();
  const run: ScenarioRun = { turns: [], finalPendingKind: null, finalOwner: null };
  const assertions: ScenarioReport["assertions"] = [];
  let judge: ScenarioReport["judge"];
  let aborted = false;
  let replyExcerpt: string | undefined;

  const sc = await createSensesScenario({ channelUserId: `eval::${scenario.id}` });
  try {
    if (scenario.setup === "presented-senior") {
      // A quote needs the recipient and visit facts, exactly like R3 in Phase 5.2.
      await saveAdvice(sc.db, sc.conversationId, { patientSubject: "self", visit: "new" });
      await seedPresentedSeniorQuote(sc);
    }

    for (const [index, spec] of scenario.turns.entries()) {
      if (budget?.aborted) {
        aborted = true;
        assertions.push({
          name: "presupuesto",
          ok: false,
          detail: `corrida detenida antes del turno ${index + 1} (${budget.abortReason ?? "tope"})`,
        });
        break;
      }

      const turn = turnOf(spec);
      const previousTrace = mode === "live"
        ? await sc.db.first<{ turn_id: string }>(
            "SELECT turn_id FROM turn_traces WHERE conversation_id=? ORDER BY started_at DESC LIMIT 1",
            [sc.conversationId],
          ).catch(() => null)
        : null;
      const result = await runScenarioTurn(sc, turn.text, {
        understanding: mode === "critical" ? turn.understanding : undefined,
        llmReply: mode === "critical" ? turn.llmReply ?? SCRIPTED_REPLY : undefined,
      });

      const observation: TurnObservation = {
        index,
        userText: turn.text,
        reply: result.reply,
        payments: result.payments,
        quotes: result.quoteRows,
        tickets: result.ticketRows,
        pendingKind: result.pendingKind,
        pendingOfferId: result.pendingOfferId,
        intent: result.intent,
        accepted: [],
        replyRoute: result.modelUsed ? "model" : null,
      };
      run.turns.push(observation);

      if (observed) {
        // Generation usage is persisted on the assistant message.
        if (result.modelUsed) {
          observed.addUsage(result.modelUsed, {
            input: result.tokensIn,
            output: result.tokensOut,
            cached: result.tokensCached,
          });
        }
        // Interpretation usage lives only in the turn trace. Charge only a new
        // trace, never the previous turn's row twice.
        const trace = await sc.db.first<{
          turn_id: string; model_interpret: string | null; tokens_in: number | null;
          tokens_out: number | null; tokens_cached: number | null;
        }>(
          "SELECT turn_id,model_interpret,tokens_in,tokens_out,tokens_cached FROM turn_traces WHERE conversation_id=? AND turn_id<>? ORDER BY started_at DESC LIMIT 1",
          [sc.conversationId, previousTrace?.turn_id ?? ""],
        ).catch(() => null);
        if (trace?.model_interpret && (trace.tokens_in || trace.tokens_out)) {
          observed.addUsage(trace.model_interpret, {
            input: trace.tokens_in ?? 0,
            output: trace.tokens_out ?? 0,
            cached: trace.tokens_cached ?? 0,
          });
        }
      }
    }

    const last = run.turns.at(-1);
    run.finalPendingKind = last?.pendingKind ?? null;
    run.finalOwner = null;

    if (!aborted) {
      for (const assertion of scenario.asserts) {
        try {
          assertions.push(assertion(run));
        } catch (error) {
          assertions.push({
            name: "assert",
            ok: false,
            detail: error instanceof Error ? error.message : String(error),
          });
        }
      }

      if (mode === "live" && !budget?.aborted && scenario.rubric && judgeConfigured(input.judgeMode, input.env)) {
        const replies = run.turns.map(turn => turn.reply).filter(Boolean);
        try {
          const verdict = await input.judge({
            id: scenario.id,
            title: scenario.title,
            rubric: scenario.rubric,
            replies,
            mode: input.judgeMode === "strong" ? "strong" : "haiku",
          }, input.env);
          judge = { passed: verdict.passed, reason: verdict.reason };
          observed?.addCost(costOfUsageConservative(verdict.model, {
            input: verdict.inputTokens,
            output: verdict.outputTokens,
            cached: 0,
          }));
        } catch (error) {
          judge = {
            passed: false,
            reason: `juez no disponible: ${error instanceof Error ? error.message : String(error)}`,
          };
        }
      }
    }

    const failed = assertions.filter(assertion => !assertion.ok);
    if (failed.length && last?.reply) replyExcerpt = last.reply.slice(0, 280);
  } catch (error) {
    assertions.push({
      name: "ejecución",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
    const last = run.turns.at(-1);
    if (last?.reply) replyExcerpt = last.reply.slice(0, 280);
  } finally {
    await sc.dispose();
  }

  const passed = assertions.length > 0 &&
    assertions.every(assertion => assertion.ok) &&
    (!judge || judge.passed);

  return {
    id: scenario.id,
    title: scenario.title,
    tags: scenario.tags,
    critical: scenario.critical,
    passed,
    durationMs: Date.now() - started,
    turns: run.turns.map(turn => turnReport(turn)),
    assertions,
    judge,
    replyExcerpt,
  };
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

export async function runEvalBatch(options: RunBatchOptions): Promise<RunBatchResult> {
  if (options.mode === "critical") return runBatch(options);
  const directory = path.resolve(options.outputDir ?? DEFAULT_OUTPUT_DIR);
  mkdirSync(directory, { recursive: true });
  const lock = path.join(directory, "live.lock");
  const descriptor = openSync(lock, "wx");
  const originalFetch = globalThis.fetch;
  try {
    return await runBatch(options);
  } finally {
    globalThis.fetch = originalFetch;
    closeSync(descriptor);
    unlinkSync(lock);
  }
}

async function runBatch(options: RunBatchOptions): Promise<RunBatchResult> {
  const mode = options.mode;
  const env = options.env ?? process.env;
  const now = options.now ?? Date.now();
  const date = new Date(now);
  const runId = options.runId ?? `${mode}-${runIdOf(date)}`;
  if (!/^[\w-]+$/.test(runId)) throw new Error("Identificador de corrida inválido");
  const outputDir = path.resolve(process.cwd(), options.outputDir ?? DEFAULT_OUTPUT_DIR);
  const scenarios = options.scenarios ?? SENSES_EVAL_SCENARIOS;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const judgeMode = judgeModeFromEnv(env);
  const judge = options.judge ?? judgeConversation;
  const models = modelsFor(mode, env, judgeMode);

  const caps = mode === "live" ? capsFromEnv(env) : null;
  if (mode === "live") {
    if (!caps) {
      throw new Error("eval:live sin topes válidos (EVAL_MAX_RUN_USD / EVAL_MAX_WEEK_USD): no se ejecuta.");
    }
    if (models.provider !== "openai" && models.provider !== "anthropic") {
      throw new Error("eval:live solo admite OpenAI y Anthropic directos.");
    }
    const apiKey = models.provider === "openai" ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error(`eval:live requiere la clave del proveedor ${models.provider}.`);
    }
    if ((env.OPENAI_BASE_URL && env.OPENAI_BASE_URL.replace(/\/$/, "") !== "https://api.openai.com/v1") ||
        (env.ANTHROPIC_BASE_URL && env.ANTHROPIC_BASE_URL.replace(/\/$/, "") !== "https://api.anthropic.com/v1")) {
      throw new Error("eval:live no admite URLs personalizadas de proveedor.");
    }
  }

  const manifest = buildManifest({
    models,
    catalog: SENSES_OFFERS,
  });

  const ledgerPath = path.join(outputDir, "ledger.json");
  const ledger = mode === "live" ? readLedger(ledgerPath, now) : [];
  const budget = mode === "live" && caps
    ? new EvalBudget({ runId, now, entries: ledger, maxRunUsd: caps.maxRunUsd, maxWeekUsd: caps.maxWeekUsd })
    : null;

  const results: ScenarioReport[] = [];
  const observed = budget ? new EvalBudget({ runId, now }) : null;
  if (budget) {
    const persist = () => writeLedger(ledgerPath, [
      ...ledger, budget.toEntry(manifest.models.generate, results.length),
    ], now);
    globalThis.fetch = budgetFetch(budget, persist, globalThis.fetch);
    budget.check();
  }
  const modeLatest = path.join(outputDir, `latest-${mode}.json`);
  const previous = readJson<EvalReport>(modeLatest);
  for (const scenario of scenarios) {
    // A budget stop leaves partial results: do not keep opening scenarios that
    // cannot spend anything.
    if (budget?.aborted) break;
    results.push(await runScenario({
      scenario, mode, budget, observed, judgeMode, judge, env,
    }));
  }
  budget?.check();

  const startedAt = new Date(now).toISOString();
  const report: EvalReport = {
    version: 1,
    runId,
    startedAt,
    finishedAt: new Date().toISOString(),
    manifest,
    summary: summarizeScenarios(results, threshold),
    budget: budget
      ? { ...budget.snapshot(), observedUsd: observed?.spentUsd, turns: observed?.turnCount ?? 0 }
      : {
          spentUsd: 0, maxRunUsd: 0, weekSpentUsd: 0, maxWeekUsd: 0,
          aborted: false, abortReason: null, turns: 0,
        },
    scenarios: results,
  };
  if (previous && previous.runId !== runId && previous.manifest) {
    report.comparison = compareReports(previous, report);
  }

  mkdirSync(outputDir, { recursive: true });
  const reportPath = path.join(outputDir, `${runId}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  writeFileSync(modeLatest, JSON.stringify(report, null, 2));
  writeFileSync(path.join(outputDir, "latest.json"), JSON.stringify(report, null, 2));

  if (budget) {
    const entry: BudgetEntry = budget.toEntry(report.manifest.models.generate, results.length);
    writeLedger(ledgerPath, [...ledger, entry], now);
  }

  return { report, gate: reportGate(report), reportPath };
}
