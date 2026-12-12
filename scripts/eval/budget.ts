import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { costOfUsageConservative, type Usage } from "../../src/pricing";

/**
 * Presupuesto de los eval live (Fase 6, etapa 3).
 *
 * Reglas duras del plan:
 *  - tope por corrida: USD 1.00
 *  - tope semanal: USD 2.00 en ventana móvil de 7 días
 *  - al llegar a cualquier tope, la corrida aborta y deja resultados parciales
 *  - sin topes configurados, el job no corre
 *
 * El cálculo es deliberadamente conservador: un modelo sin tarifa conocida se
 * cobra a la tarifa más cara del catálogo (`costOfUsageConservative`), nunca a
 * la más barata. Así el tope no se supera por subestimar tokens.
 */

export const DEFAULT_MAX_RUN_USD = 1.0;
export const DEFAULT_MAX_WEEK_USD = 2.0;
export const WEEK_MS = 7 * 86_400_000;

export interface BudgetEntry {
  at: number;
  runId: string;
  model: string;
  costUsd: number;
  scenarios: number;
}

export interface BudgetCaps {
  maxRunUsd: number;
  maxWeekUsd: number;
}

export type BudgetStopReason = "run_cap" | "week_cap" | "no_cap";

export interface BudgetCheck {
  ok: boolean;
  reason?: BudgetStopReason;
  spentUsd: number;
  weekSpentUsd: number;
  maxRunUsd: number;
  maxWeekUsd: number;
}

export function entriesInWeek(entries: BudgetEntry[], now: number): BudgetEntry[] {
  return entries.filter(entry => entry.at > now - WEEK_MS);
}

export function weekSpent(entries: BudgetEntry[], now: number): number {
  return entriesInWeek(entries, now).reduce((sum, entry) => sum + entry.costUsd, 0);
}

/** Keeps a short history for the local ledger; never grows without bound. */
export function pruneLedger(entries: BudgetEntry[], now: number, days = 30): BudgetEntry[] {
  return entries.filter(entry => entry.at > now - days * 86_400_000);
}

export class EvalBudget {
  readonly runId: string;
  readonly maxRunUsd: number;
  readonly maxWeekUsd: number;
  private readonly now: number;
  private readonly entries: BudgetEntry[];
  private spent = 0;
  private turns = 0;
  private stopReason: BudgetStopReason | null = null;

  constructor(opts: {
    runId: string;
    entries?: BudgetEntry[];
    now?: number;
    maxRunUsd?: number;
    maxWeekUsd?: number;
  }) {
    this.runId = opts.runId;
    this.entries = opts.entries ?? [];
    this.now = opts.now ?? Date.now();
    this.maxRunUsd = opts.maxRunUsd ?? DEFAULT_MAX_RUN_USD;
    this.maxWeekUsd = opts.maxWeekUsd ?? DEFAULT_MAX_WEEK_USD;
  }

  get spentUsd(): number { return this.spent; }
  get turnCount(): number { return this.turns; }
  /** Previous runs in the window plus what this run already spent. */
  get weekSpentUsd(): number { return weekSpent(this.entries, this.now) + this.spent; }
  get aborted(): boolean { return this.stopReason !== null; }
  get abortReason(): BudgetStopReason | null { return this.stopReason; }
  get remainingRunUsd(): number { return Math.max(0, this.maxRunUsd - this.spent); }

  /** Call before starting another scenario or turn. */
  check(): BudgetCheck {
    if (this.stopReason) return { ...this.baseCheck(), ok: false, reason: this.stopReason };
    if (!(this.maxRunUsd > 0) || !(this.maxWeekUsd > 0)) {
      // The plan is explicit: no configured cap means the job does not run.
      this.stopReason = "no_cap";
      return { ...this.baseCheck(), ok: false, reason: "no_cap" };
    }
    if (this.spent >= this.maxRunUsd - 1e-9) {
      this.stopReason = "run_cap";
      return { ...this.baseCheck(), ok: false, reason: "run_cap" };
    }
    if (this.weekSpentUsd >= this.maxWeekUsd - 1e-9) {
      this.stopReason = "week_cap";
      return { ...this.baseCheck(), ok: false, reason: "week_cap" };
    }
    return { ...this.baseCheck(), ok: true };
  }

  /**
   * Checks whether the *next* call can run without crossing a cap. The runner
   * estimates a conservative per-turn cost, so a single call is never the
   * reason a hard cap is crossed.
   */
  canSpend(nextUsd: number): boolean {
    if (!this.check().ok) return false;
    const next = Math.max(0, nextUsd);
    if (this.spent + next > this.maxRunUsd + 1e-9) {
      this.stopReason ??= "run_cap";
      return false;
    }
    if (this.weekSpentUsd + next > this.maxWeekUsd + 1e-9) {
      this.stopReason ??= "week_cap";
      return false;
    }
    return true;
  }

  /** Adds the conservative cost of one model call. Returns the added cost. */
  addUsage(model: string, usage: Usage): number {
    const cost = costOfUsageConservative(model, usage);
    this.addObservedCost(cost);
    return cost;
  }

  addObservedCost(costUsd: number): void {
    this.addCost(costUsd);
    this.turns++;
  }

  addCost(costUsd: number): void {
    if (!Number.isFinite(costUsd) || costUsd <= 0) return;
    this.spent += costUsd;
    if (this.spent >= this.maxRunUsd - 1e-9) this.stopReason ??= "run_cap";
  }

  /** Marks the weekly cap as the stop reason (checked before the next call). */
  stopAtWeekCap(): void {
    this.stopReason ??= "week_cap";
  }

  /** Ledger row for this run (partial when aborted). */
  toEntry(model: string, scenarios: number): BudgetEntry {
    return { at: this.now, runId: this.runId, model, costUsd: this.spent, scenarios };
  }

  snapshot(): {
    spentUsd: number; maxRunUsd: number; weekSpentUsd: number; maxWeekUsd: number;
    aborted: boolean; abortReason: BudgetStopReason | null; turns: number;
  } {
    return {
      spentUsd: this.spent,
      maxRunUsd: this.maxRunUsd,
      weekSpentUsd: this.weekSpentUsd,
      maxWeekUsd: this.maxWeekUsd,
      aborted: this.aborted,
      abortReason: this.abortReason,
      turns: this.turns,
    };
  }

  private baseCheck(): BudgetCheck {
    return {
      ok: true,
      spentUsd: this.spent,
      weekSpentUsd: this.weekSpentUsd,
      maxRunUsd: this.maxRunUsd,
      maxWeekUsd: this.maxWeekUsd,
    };
  }
}

/** Reads caps from env, or null when any cap is missing/invalid. */
export function capsFromEnv(env: Record<string, string | undefined>): BudgetCaps | null {
  const run = Number(env.EVAL_MAX_RUN_USD ?? DEFAULT_MAX_RUN_USD);
  const week = Number(env.EVAL_MAX_WEEK_USD ?? DEFAULT_MAX_WEEK_USD);
  if (!Number.isFinite(run) || run <= 0 || !Number.isFinite(week) || week <= 0) return null;
  return { maxRunUsd: Math.min(run, DEFAULT_MAX_RUN_USD), maxWeekUsd: Math.min(week, DEFAULT_MAX_WEEK_USD) };
}

/** Only a missing ledger means there is no previous spend. */
export function readLedger(file: string, now = Date.now()): BudgetEntry[] {
  try {
    const raw = readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(isBudgetEntry)) {
      throw new Error("Ledger de eval inválido");
    }
    return pruneLedger(parsed, now);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export function writeLedger(file: string, entries: BudgetEntry[], now = Date.now()): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, JSON.stringify(pruneLedger(entries, now), null, 2));
  renameSync(temporary, file);
}

function isBudgetEntry(value: unknown): value is BudgetEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.at === "number" && typeof entry.runId === "string" &&
    typeof entry.model === "string" && typeof entry.costUsd === "number" &&
    Number.isFinite(entry.costUsd) && entry.costUsd >= 0 &&
    typeof entry.scenarios === "number";
}
