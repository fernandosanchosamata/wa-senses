#!/usr/bin/env tsx
/**
 * Lanzador cross-platform del eval (Fase 6, etapa 3).
 *
 * Vitest corre el runner para poder conservar el harness aislado de SENSES
 * (que reemplaza `agents`, el canal de salida y —solo en modo simulado— el
 * intérprete y el modelo). Este wrapper fija `EVAL_MODE` sin depender de la
 * sintaxis de variables de entorno del shell.
 *
 *   pnpm eval:critical   → simulado, sin red, sin gasto
 *   pnpm eval:live       → modelo real, juez opcional, con tope duro
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderReport, reportGate, type EvalReport } from "./report";

const mode = process.argv[2] === "live" ? "live" : "critical";
const runId = `${mode}-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`;
const vitest = path.resolve(process.cwd(), "node_modules/vitest/vitest.mjs");

const result = spawnSync(
  process.execPath,
  [vitest, "run", "--config", "vitest.eval.config.ts", "test/eval/live/eval-runner.test.ts"],
  {
    stdio: "inherit",
    env: { ...process.env, EVAL_MODE: mode, EVAL_RUN_ID: runId },
  },
);

if (result.error) {
  console.error(`No se pudo iniciar Vitest: ${result.error.message}`);
  process.exit(1);
}
const reportPath = path.resolve("eval-results", `${runId}.json`);
if (existsSync(reportPath)) {
  const report = JSON.parse(readFileSync(reportPath, "utf8")) as EvalReport;
  console.log(`\n${renderReport(report)}\n\nInforme JSON: ${reportPath}`);
  for (const reason of reportGate(report).reasons) console.log(`BLOQUEO: ${reason}`);
}
process.exit(result.status ?? 1);
