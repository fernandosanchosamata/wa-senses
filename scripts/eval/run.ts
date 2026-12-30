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

import { GEMINI_BOT, requireFreeProject } from "./gemini";

const gemini = process.argv[2] === "gemini";
if (gemini) requireFreeProject(process.env);
const kilo = process.argv[2] === "kilo";
const free = kilo || process.argv[2] === "free";
const groq = process.argv[2] === "groq";
const cloudflare = process.argv[2] === "cloudflare";
const mode = process.argv[2] === "live" || gemini || free || groq || cloudflare ? "live" : "critical";
const runId = `${mode}-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`;
const vitest = path.resolve(process.cwd(), "node_modules/vitest/vitest.mjs");

const result = spawnSync(
  process.execPath,
  [vitest, "run", "--config", "vitest.eval.config.ts", "test/eval/live/eval-runner.test.ts"],
  {
    stdio: "inherit",
    env: { ...process.env, EVAL_MODE: mode, EVAL_RUN_ID: runId,
      EVAL_GEMINI: gemini ? "1" : "0",
      ...(gemini ? { EVAL_SCENARIOS: process.argv.slice(3).filter(arg => arg !== "--").join(","),
        EVAL_FREE: "0", EVAL_GROQ: "0", EVAL_CLOUDFLARE: "0", EVAL_JUDGE: "gemini",
        EVAL_MODEL: GEMINI_BOT, LLM_PROVIDER: "google", LLM_FALLBACK_PROVIDER: "none" } :
        free ? { EVAL_KILO_ONLY: kilo ? "1" : process.env.EVAL_KILO_ONLY, EVAL_SCENARIOS: process.argv.slice(3).filter(arg => arg !== "--").join(","), EVAL_FREE: "1", EVAL_GROQ: "0", EVAL_CLOUDFLARE: "0", EVAL_JUDGE: "free", LLM_PROVIDER: "openrouter",
        EVAL_MODEL: "liquid/lfm-3-1.7b:free", LLM_FALLBACK_PROVIDER: "none" } :
        groq ? { EVAL_FREE: "0", EVAL_GROQ: "1", EVAL_CLOUDFLARE: "0", EVAL_JUDGE: "groq",
          EVAL_MODEL: "openai/gpt-oss-120b", LLM_FALLBACK_PROVIDER: "none" } :
        cloudflare ? { EVAL_FREE: "0", EVAL_GROQ: "0", EVAL_CLOUDFLARE: "1",
          EVAL_JUDGE: "cloudflare", EVAL_MODEL: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
          LLM_FALLBACK_PROVIDER: "none" } :
        { EVAL_SCENARIOS: process.argv.slice(3).filter(arg => arg !== "--").join(","), EVAL_FREE: "0", EVAL_GROQ: "0", EVAL_CLOUDFLARE: "0" }) },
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
