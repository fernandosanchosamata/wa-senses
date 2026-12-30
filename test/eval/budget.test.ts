import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { budgetFetch, observedCost } from "../../scripts/eval/budget-fetch";
import {
  EvalBudget,
  capsFromEnv,
  readLedger,
  weekSpent,
  writeLedger,
  type BudgetEntry,
} from "../../scripts/eval/budget";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);

const entry = (at: number, costUsd: number, runId = "r"): BudgetEntry => ({
  at, runId, model: "m", costUsd, scenarios: 1,
});

describe("EvalBudget", () => {
  it("cobra y acumula el costo de varios usos", () => {
    const budget = new EvalBudget({ runId: "r1", now: NOW });
    budget.addUsage("claude-haiku-4-5-20251001", { input: 1_000_000, output: 0, cached: 0 });
    expect(budget.spentUsd).toBeCloseTo(0.8, 6);
    expect(budget.turnCount).toBe(1);
  });

  it("no subestima un modelo sin tarifa conocida", () => {
    const budget = new EvalBudget({ runId: "r1", now: NOW });
    budget.addUsage("modelo-desconocido", { input: 1_000_000, output: 0, cached: 0 });
    expect(budget.spentUsd).toBeCloseTo(5, 6);
  });

  it("aborta al llegar al tope por corrida", () => {
    const budget = new EvalBudget({ runId: "r1", now: NOW, maxRunUsd: 0.25 });
    budget.addCost(0.25);
    expect(budget.check()).toMatchObject({ ok: false, reason: "run_cap" });
    expect(budget.aborted).toBe(true);
  });

  it("no deja empezar un turno que cruzaría el tope", () => {
    const budget = new EvalBudget({ runId: "r1", now: NOW, maxRunUsd: 0.25 });
    budget.addCost(0.249);
    expect(budget.canSpend(0.005)).toBe(false);
    expect(budget.abortReason).toBe("run_cap");
  });

  it("respeta la ventana móvil de 7 días", () => {
    const entries = [entry(NOW - 8 * DAY, 0.9), entry(NOW - 2 * DAY, 0.2)];
    expect(weekSpent(entries, NOW)).toBeCloseTo(0.2, 6);
    const budget = new EvalBudget({ runId: "r2", entries, now: NOW, maxWeekUsd: 1 });
    expect(budget.weekSpentUsd).toBeCloseTo(0.2, 6);
  });

  it("aborta por tope semanal", () => {
    const budget = new EvalBudget({
      runId: "r2", entries: [entry(NOW - DAY, 1)], now: NOW, maxWeekUsd: 1,
    });
    expect(budget.check()).toMatchObject({ ok: false, reason: "week_cap" });
  });

  it("cuenta el gasto de esta corrida dentro del tope semanal", () => {
    const budget = new EvalBudget({
      runId: "r2", entries: [entry(NOW - DAY, 0.5)], now: NOW,
      maxRunUsd: 1, maxWeekUsd: 1,
    });
    budget.addCost(0.4);
    expect(budget.weekSpentUsd).toBeCloseTo(0.9, 6);
    expect(budget.canSpend(0.2)).toBe(false);
    expect(budget.abortReason).toBe("week_cap");
  });

  it("sin topes válidos no corre", () => {
    const budget = new EvalBudget({ runId: "r3", now: NOW, maxRunUsd: 0, maxWeekUsd: 1 });
    expect(budget.check()).toMatchObject({ ok: false, reason: "no_cap" });
  });

  it("lee los topes del entorno y rechaza valores inválidos", () => {
    expect(capsFromEnv({})).toEqual({ maxRunUsd: 2, maxWeekUsd: 8 });
    expect(capsFromEnv({ EVAL_MAX_RUN_USD: "3", EVAL_MAX_WEEK_USD: "9" })).toEqual({ maxRunUsd: 2, maxWeekUsd: 8 });
    expect(capsFromEnv({ EVAL_MAX_RUN_USD: "0" })).toBeNull();
    expect(capsFromEnv({ EVAL_MAX_WEEK_USD: "no" })).toBeNull();
    expect(capsFromEnv({ EVAL_MAX_RUN_USD: "0.1", EVAL_MAX_WEEK_USD: "0.5" }))
      .toEqual({ maxRunUsd: 0.1, maxWeekUsd: 0.5 });
  });

  it("persiste el libro y descarta entradas fuera de 30 días", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-budget-"));
    const file = path.join(dir, "ledger.json");
    try {
      writeLedger(file, [entry(NOW - 40 * DAY, 1), entry(NOW - DAY, 0.1)], NOW);
      const raw = JSON.parse(readFileSync(file, "utf8")) as BudgetEntry[];
      expect(raw).toHaveLength(1);
      const loaded = readLedger(file, NOW);
      expect(loaded).toHaveLength(1);
      expect(loaded[0].costUsd).toBeCloseTo(0.1, 6);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("un libro ilegible no bloquea la corrida", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "eval-budget-"));
    try {
      expect(readLedger(path.join(dir, "missing.json"), NOW)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it("persiste la reserva antes de enviar y bloquea el siguiente intento sin saldo", async () => {
  const budget = new EvalBudget({ runId: "guard", maxRunUsd: 0.003 });
  const events: string[] = [];
  const guarded = budgetFetch(budget, () => events.push("ledger"), async () => {
    events.push("fetch");
    throw new Error("respuesta perdida");
  });
  const url = "https://api.openai.com/v1/chat/completions";
  const request = { body: JSON.stringify({ model: "gpt-4.1-mini", max_completion_tokens: 500 }) };
  await expect(guarded(url, request)).rejects.toThrow("respuesta perdida");
  await expect(guarded(url, request)).rejects.toThrow("Presupuesto");
  expect(events).toEqual(["ledger", "fetch"]);
  expect(budget.abortReason).toBe("run_cap");
});

it("OpenRouter limita precios antes de enviar y rechaza modelos no presupuestados", async () => {
  const budget = new EvalBudget({ runId: "router" });
  const events: string[] = [];
  let body: any;
  const guarded = budgetFetch(budget, () => events.push("ledger"), async (_url, init) => {
    events.push("fetch");
    body = JSON.parse(String(init?.body));
    return new Response("{}");
  });
  const url = "https://openrouter.ai/api/v1/chat/completions";
  await guarded(url, { body: JSON.stringify({ model: "openai/gpt-4.1-mini", max_tokens: 500 }) });
  expect(events).toEqual(["ledger", "fetch"]);
  expect(body.provider.max_price).toEqual({ prompt: 0.5, completion: 2, request: 0 });
  expect(budget.spentUsd).toBeGreaterThan(0);
  expect(budget.spentUsd).toBeLessThan(0.003);
  await expect(guarded(url, { body: JSON.stringify({ model: "openrouter/auto", max_tokens: 500 }) }))
    .rejects.toThrow("sin límite de salida verificable");
  expect(events).toHaveLength(2);
});

it("estima el uso de OpenRouter con los límites de tarifa del modelo", () => {
  expect(observedCost("openai/gpt-4.1-mini", { input: 1850, output: 193, cached: 0 }))
    .toBeCloseTo(0.001311);
});

it("el modo gratuito rechaza solicitudes pagas y reserva cero", async () => {
  const budget = new EvalBudget({ runId: "free" });
  const send = async () => new Response("{}");
  const guarded = budgetFetch(budget, () => {}, send, true);
  const url = "https://openrouter.ai/api/v1/chat/completions";
  await guarded(url, { body: JSON.stringify({ model: "liquid/lfm-3-1.7b:free", max_tokens: 500 }) });
  await guarded(url, { body: JSON.stringify({ model: "nvidia/nemotron-3-ultra-550b-a55b:free", max_tokens: 500 }) });
  expect(budget.spentUsd).toBe(0);
  await expect(guarded(url, { body: JSON.stringify({ model: "openai/gpt-4.1-mini", max_tokens: 500 }) }))
    .rejects.toThrow("bloqueó");
  await expect(guarded("https://api.openai.com/v1/chat/completions",
    { body: JSON.stringify({ model: "gpt-4.1-mini", max_tokens: 500 }) })).rejects.toThrow("bloqueó");
});

it("el modo Groq solo permite llamadas a Groq y reserva presupuesto", async () => {
  const budget = new EvalBudget({ runId: "groq" });
  const guarded = budgetFetch(budget, () => {}, async () => new Response("{}"), false, true);
  await guarded("https://api.groq.com/openai/v1/chat/completions", {
    body: JSON.stringify({ model: "openai/gpt-oss-120b", max_tokens: 500 }),
  });
  expect(budget.spentUsd).toBeGreaterThan(0);
  await expect(guarded("https://openrouter.ai/api/v1/chat/completions", {
    body: JSON.stringify({ model: "openai/gpt-4.1-mini", max_tokens: 500 }),
  })).rejects.toThrow("otro proveedor");
});

it("eval Cloudflare limita proveedor, cuenta, modelo y reserva antes de enviar", async () => {
  const account = "a".repeat(32);
  const budget = new EvalBudget({ runId: "cloudflare" });
  let persisted = false;
  let sentBody: any;
  const guarded = budgetFetch(budget, () => { persisted = true; }, async (_url, init) => {
    expect(persisted).toBe(true);
    sentBody = JSON.parse(String(init?.body));
    return new Response("{}");
  }, false, false, account);
  const body = JSON.stringify({ model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", max_tokens: 400,
    messages: [{ role: "user", content: [{ type: "text", text: "hola" }] }] });
  await guarded(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, { body });
  expect(budget.spentUsd).toBeGreaterThan(0);
  expect(sentBody.messages[0].content).toBe("hola");
  await expect(guarded("https://api.openai.com/v1/chat/completions", {
    body: JSON.stringify({ model: "gpt-4.1-mini", max_tokens: 400 }),
  })).rejects.toThrow("otro modelo o proveedor");
  await expect(guarded(`https://api.cloudflare.com/client/v4/accounts/${"b".repeat(32)}/ai/v1/chat/completions`, { body }))
    .rejects.toThrow("Proveedor o formato");
});
