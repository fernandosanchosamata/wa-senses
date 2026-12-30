import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  assertDelivered,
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
import { SettingsRepo, SETTING_KEYS } from "../../src/db/settings";
import { emptyHours, hoursPrompt } from "../../src/commerce/hours";
import { saveAdvice } from "../../src/commerce/advice";
import { publicDescription } from "../../src/commerce/public-offers";
import {
  EvalBudget,
  capsFromEnv,
  readLedger,
  weekSpent,
  writeLedger,
  type BudgetEntry,
} from "./budget";
import { diagnostics } from "./diagnostics";
import { evidence } from "./knowledge";
import { buildManifest, sha256 } from "./manifest";
import { budgetFetch, observedCost } from "./budget-fetch";
import { GEMINI_BOT, GEMINI_JUDGE, geminiFetch, requireFreeProject, type GeminiUsage } from "./gemini";
import { FALLBACK_MODEL, kiloOnly, freeFallbackFetch, type FreeFallbackEvent } from "./free-fallback";
import {
  turnReport,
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
  if (env.EVAL_GEMINI === "1") return { provider: "gemini", interpret: GEMINI_BOT, generate: GEMINI_BOT, judge: GEMINI_JUDGE };
  if (kiloOnly(env)) return {
    provider: "kilo", interpret: FALLBACK_MODEL, generate: FALLBACK_MODEL, judge: FALLBACK_MODEL,
  };
  if (env.EVAL_GROQ === "1") {
    return { provider: "groq", interpret: "openai/gpt-oss-120b",
      generate: "openai/gpt-oss-120b", judge: judgeConfigured(judgeMode, env) ? judgeModelId(judgeMode, "groq") : null };
  }
  if (env.EVAL_CLOUDFLARE === "1") {
    return { provider: "cloudflare", interpret: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      generate: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      judge: judgeConfigured(judgeMode, env) ? judgeModelId(judgeMode, "cloudflare") : null };
  }
  const provider = env.LLM_PROVIDER ?? (env.OPENROUTER_API_KEY ? "openrouter" :
    env.EVAL_MODEL || (!env.ANTHROPIC_API_KEY && env.OPENAI_API_KEY) ? "openai" : "anthropic");
  const fast = provider === "openrouter"
    ? env.EVAL_MODEL ?? env.OPENROUTER_MODEL_FAST ?? "openai/gpt-4.1-mini"
    : provider === "openai"
    ? env.EVAL_MODEL ?? env.OPENAI_MODEL_FAST ?? "gpt-4o-mini"
    : env.ANTHROPIC_MODEL_FAST ?? "claude-haiku-4-5-20251001";
  const strong = provider === "openrouter"
    ? env.EVAL_MODEL ?? env.OPENROUTER_MODEL_SMART ?? fast
    : provider === "openai"
    ? env.EVAL_MODEL ?? env.OPENAI_MODEL_SMART ?? "gpt-4o"
    : env.ANTHROPIC_MODEL_SMART ?? "claude-sonnet-4-5-20250929";
  const judgeActive = judgeConfigured(judgeMode, { ...env, LLM_PROVIDER: provider });
  return {
    provider,
    interpret: fast,
    generate: strong,
    judge: !judgeActive ? null : judgeModelId(judgeMode, provider),
  };
}

type Snapshot = { settings: Record<string,string>; offers: typeof SENSES_OFFERS };

function pilotSnapshot(): Snapshot {
  const snapshot: Snapshot = JSON.parse(readFileSync("eval-results/settings.local.json","utf8").replace(/^\uFEFF/,""));
  if (!snapshot.settings.business_context || !snapshot.settings.custom_instructions || !snapshot.settings.commercial_payment_instructions)
    throw new Error("Snapshot incompleto");
  // Preserve replay IDs and use the actual prices and terms.
  for (const fixture of SENSES_OFFERS) {
    const matches = snapshot.offers.filter(o => o.name === fixture.name && o.category === fixture.category);
    if (matches.length !== 1) throw new Error("Oferta ambigua o ausente: "+fixture.id);
    matches[0].id = fixture.id;
  }
  return snapshot;
}

async function runScenario(input: {
  snapshot?: Snapshot;
  scenario: EvalScenario;
  gemini?: GeminiUsage;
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
  const turns: ScenarioTurnReport[] = [];
  let initialQuoteId: string | undefined;

  const sc = await createSensesScenario({ snapshot: input.snapshot, channelUserId: `eval::${scenario.id}` });
  try {
    const hours = scenario.setup==="business-hours"?emptyHours():undefined;
    if(hours){
      hours.week.general.fill("08:00-13:00, 14:00-20:00",1,6);
      hours.week.virtual[1]="10:00-12:00";
      hours.exceptions["2026-12-25"]={general:"cerrado"};
      await new SettingsRepo(sc.db).set(SETTING_KEYS.hours,JSON.stringify(hours));
    }
    if (scenario.setup === "presented-senior") {
      // A quote needs the recipient and visit facts, exactly like R3 in Phase 5.2.
      await saveAdvice(sc.db, sc.conversationId, { patientSubject: "self", visit: "new" });
      initialQuoteId = await seedPresentedSeniorQuote(sc);
    }

    for (const [index, spec] of scenario.turns.entries()) {
      if (input.gemini?.stopped) {
        aborted = true;
        assertions.push({ name: "Gemini", ok: false, detail: input.gemini.stopped });
        break;
      }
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
      const previousTrace = await sc.db.first<{ turn_id: string }>(
        "SELECT turn_id FROM turn_traces WHERE conversation_id=? ORDER BY rowid DESC LIMIT 1",
        [sc.conversationId],
      ).catch(() => undefined);
      const source = turn.topic ? evidence(turn.topic, turn.text, turn.missingSource) : undefined;
      const result = await runScenarioTurn(sc, turn.text, {
        knowledge: source?.knowledge,
        understanding: mode === "critical" ? turn.understanding : undefined,
        llmReply: mode === "critical" ? turn.llmReply ?? source?.reply ?? SCRIPTED_REPLY : undefined,
        llmTool: mode === "critical" ? turn.llmTool : undefined,
      });

      const stored = await sc.db.first<{ complete:number; pending: string|null; matches: number; receipts: number; payments: number }>(
        `SELECT json_extract(metadata,'$.commercialRegistration.pending') pending,
          json_extract(metadata,'$.commercialRegistration.done') AND json_extract(metadata,'$.commercialRegistration.contactConfirmed') AS complete,
          lower(json_extract(metadata,'$.commercialRegistration.patientName'))=lower(?) matches,
          (SELECT count(*) FROM payment_receipts r JOIN commercial_payments p ON r.payment_id=p.id WHERE p.conversation_id=c.id AND r.conversation_id=c.id) receipts,
          (SELECT count(*) FROM commercial_payments p WHERE p.conversation_id=c.id AND p.status='pending') payments
         FROM conversations c WHERE c.id=?`, [turn.expectedPatient ?? null, sc.conversationId]);
      if (["retorno-chat-explicar-adelanto","registro-propio-contacto"].includes(scenario.id)) {
        const firstQuote = scenario.id==="registro-propio-contacto" ? 3 : 2;
        if(index>firstQuote) assertions.push({
          name:"sin recotizar ni repetir preguntas en T"+(index+1),
          ok: !result.assistantToolCalls.some(call=>call && typeof call==="object" && "toolName" in call && call.toolName==="quoteService")
            && !turns.some(t=>t.reply?.trim()===result.reply.trim()) && !/90[.,]00/.test(result.reply),
        });
        if(index===scenario.turns.length-1){
          const lead=await sc.db.first<{total:number; confirmed:number}>(`SELECT count(*) total,
            sum(CASE WHEN json_extract(l.metadata,'$.contact_confirmed')='true' AND l.contact IS NOT NULL
              AND l.name=json_extract(c.metadata,'$.conversationState.registration.patientName')
              AND json_extract(c.metadata,'$.conversationState.registration.done')=1 THEN 1 ELSE 0 END) confirmed
            FROM leads l JOIN conversations c ON c.id=l.conversation_id WHERE c.id=?`,[sc.conversationId]);
          assertions.push({name:"un lead y registro coherente", ok:lead?.total===1 && (firstQuote===2||lead.confirmed===1)});
        }
      }
      const observation: TurnObservation = {
        registrationComplete: stored?.complete===1, registrationPending: stored?.pending, patientMatches: turn.expectedPatient ? stored?.matches===1 : undefined,
        linkedReceipts: stored?.receipts, pendingPayments: stored?.payments,
        index,
        userText: turn.text,
        reply: result.reply,
        payments: result.payments,
        quotes: result.quoteRows,
        tickets: result.ticketRows,
        leads: result.leads,
        pendingKind: result.pendingKind,
        pendingOfferId: result.pendingOfferId,
        intent: result.intent,
        accepted: [],
        replyRoute: result.modelUsed ? "model" : null,
      };
      // Only read the latest row. A skipped trace must never reuse an older turn.
      const latest = await sc.db.first<{
        turn_id: string; trace: string; model_interpret: string | null;
        tokens_in: number | null; tokens_out: number | null; tokens_cached: number | null;
      }>(
        "SELECT turn_id,trace,model_interpret,tokens_in,tokens_out,tokens_cached FROM turn_traces WHERE conversation_id=? ORDER BY rowid DESC LIMIT 1",
        [sc.conversationId],
      ).catch(() => null);
      const trace = previousTrace !== undefined && latest?.turn_id !== previousTrace?.turn_id ? latest : null;
      const report = turnReport(observation, run.turns.at(-1), initialQuoteId, trace?.trace);
      report.interpreterModel = trace?.model_interpret ?? null;
      report.diagnostics = diagnostics(result);
      report.knowledgeSource = result.knowledgeInjected ? source?.sourceId ?? null : null;
      const emptyHandled = source?.knowledge.result.status === "not_found" && result.knowledgeCalled &&
        report.replyRoute === "missing_information" && !result.llmCalled &&
        result.assistantToolCalls.some(call => !!call && typeof call === "object" && "toolName" in call &&
          call.toolName === "searchKb" && "status" in call && call.status === "not_found");
      if (source) assertions.push({
        name: turn.missingSource ? "maneja la búsqueda vacía sin generar afirmaciones en el turno " + report.index
          : "entrega el contexto previsto al modelo en el turno " + report.index,
        ok: turn.missingSource ? !!emptyHandled : result.knowledgeInjected,
      });
      // Only controlled documents and observed catalog IDs. Never forward raw tool payloads.
      const ids = new Set(result.quoteRows.map(q => q.offerId));
      for (const call of result.assistantToolCalls) {
        if (call && typeof call === "object" && "toolName" in call && call.toolName === "catalogQuery" &&
            "offerIds" in call && Array.isArray(call.offerIds)) {
          for (const id of call.offerIds) if (typeof id === "string") ids.add(id);
        }
      }
      const documents = result.knowledgeInjected && source ? source.knowledge.result.results : [];
      report.evidence = {
        status: documents.length ? "found" : emptyHandled || (source && result.knowledgeInjected) ? "not_found" : "not_used",
        documents,
        catalog: SENSES_OFFERS.filter(o => ids.has(o.id) && o.active && !o.conflict)
          .map((o, index) => {
            const offer=input.snapshot?.offers.find(row=>row.id===o.id)??o;
            const description=publicDescription(offer.description??o.description??"", offer.category??o.category??"");
            return {key:`catalogo-${index+1}`,name:offer.name??o.name,modality:offer.modality??"",description,
              sessions:offer.sessions??null,priceMinor:offer.price_minor??null,advanceMinor:offer.advance_minor??null,
              audiences:offer.audiences,ageMin:offer.age_min,ageMax:offer.age_max};
          }),
      };
      if (result.assistantToolCalls.some(call=>call && typeof call==="object" &&
          "toolName" in call && call.toolName==="continuityContact" && "status" in call && call.status==="continuity_choice")) {
        report.evidence.callbackPolicy="El flujo de continuidad permite ofrecer una solicitud de llamada con un psicólogo del Call Center. No garantiza que se realice ni cuándo.";
      }
      if(hours){
        report.evidence.documents.push({id:"synthetic/business-hours-v1",text:hoursPrompt(hours)});
        report.evidence.status="found";
        report.knowledgeSource="synthetic/business-hours-v1";
        assertions.push({name:"ruta administrativa sin generación T"+report.index,ok:report.replyRoute==="hours"&&!result.llmCalled&&!result.knowledgeCalled});
      }
      const repeated = turns.find(t => t.reply?.trim() === result.reply.trim());
      if (repeated && result.reply.trim()) report.repeatedFrom = repeated.index;
      turns.push(report);
      run.turns.push(observation);

      if (observed) {
        // Generation usage is persisted on the assistant message.
        if (result.modelUsed) {
          observed.addObservedCost(observedCost(result.modelUsed, {
            input: result.tokensIn,
            output: result.tokensOut,
            cached: result.tokensCached,
          }));
        }
        if (trace?.model_interpret && (trace.tokens_in || trace.tokens_out)) {
          observed.addObservedCost(observedCost(trace.model_interpret, {
            input: trace.tokens_in ?? 0,
            output: trace.tokens_out ?? 0,
            cached: trace.tokens_cached ?? 0,
          }));
        }
      }
    }

    const last = run.turns.at(-1);
    run.finalPendingKind = last?.pendingKind ?? null;
    run.finalOwner = null;

    if (!aborted) {
      for (const assertion of [assertDelivered, ...scenario.asserts]) {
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
        const judgeStarted = Date.now();
        const replies = run.turns.map(turn => turn.reply);
        try {
          const verdict = await input.judge({
            id: scenario.id,
            title: scenario.title,
            rubric: scenario.rubric,
            replies,
            userMessages: run.turns.map(turn => turn.userText),
            evidence: turns.map(turn => turn.evidence),
            mode: input.judgeMode === "off" ? "haiku" : input.judgeMode,
          }, input.env);
          judge = { passed: verdict.passed, reason: verdict.reason, durationMs: Date.now() - judgeStarted };
          observed?.addCost(observedCost(verdict.model, {
            input: verdict.inputTokens,
            output: verdict.outputTokens,
            cached: 0,
          }));
        } catch (error) {
          judge = {
            passed: false,
            durationMs: Date.now() - judgeStarted,
            reason: `juez no disponible: ${error instanceof Error ? error.message : String(error)}`,
          };
        }
      }
    }

  } catch (error) {
    assertions.push({
      name: "ejecución",
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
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
    turns,
    assertions,
    judge,
    replyExcerpt: passed ? undefined : turns.at(-1)?.reply?.slice(0, 280),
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
  const free = mode === "live" && env.EVAL_FREE === "1";
  const groq = mode === "live" && env.EVAL_GROQ === "1";
  const cloudflare = mode === "live" && env.EVAL_CLOUDFLARE === "1";
  const google = mode === "live" && env.EVAL_GEMINI === "1";
  if (google) {
    requireFreeProject(env);
    if (free || groq || cloudflare || env.EVAL_MODEL !== GEMINI_BOT || env.EVAL_JUDGE !== "gemini") {
      throw new Error("Configuración de Gemini incompatible");
    }
  }
  if (free && (env.LLM_PROVIDER !== "openrouter" || env.EVAL_MODEL !== "liquid/lfm-3-1.7b:free" || env.EVAL_JUDGE !== "free")) {
    throw new Error("Eval gratuito requiere el modelo y el juez gratuitos");
  }
  if (free && !env.KILO_API_KEY?.trim()) throw new Error("Falta KILO_API_KEY para el respaldo gratuito.");
  if (groq && (free || env.EVAL_MODEL !== "openai/gpt-oss-120b" || env.EVAL_JUDGE !== "groq")) {
    throw new Error("Eval Groq requiere el modelo y el juez configurados para Groq");
  }
  if (cloudflare && (free || groq || env.EVAL_MODEL !== "@cf/meta/llama-3.3-70b-instruct-fp8-fast" ||
      env.EVAL_JUDGE !== "cloudflare" || !/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID ?? ""))) {
    throw new Error("Eval Cloudflare requiere una cuenta válida, el modelo y el juez configurados.");
  }
  const now = options.now ?? Date.now();
  const date = new Date(now);
  const runId = options.runId ?? `${mode}-${runIdOf(date)}`;
  if (!/^[\w-]+$/.test(runId)) throw new Error("Identificador de corrida inválido");
  const outputDir = path.resolve(process.cwd(), options.outputDir ?? DEFAULT_OUTPUT_DIR);
  const all = options.scenarios ?? SENSES_EVAL_SCENARIOS;
  const selected = mode === "live" && env.EVAL_SCENARIOS ? [...new Set(env.EVAL_SCENARIOS.split(","))] : [];
  const scenarios = selected.length ? selected.map(id => {
    const scenario = all.find(item => item.id === id);
    if (!scenario) throw new Error("Escenario desconocido: " + id);
    return scenario;
  }) : all;
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const judgeMode = judgeModeFromEnv(env);
  if (mode === "live" && judgeMode === "groq" && !env.GROQ_API_KEY) {
    throw new Error("Falta GROQ_API_KEY para el juez Groq.");
  }
  const judge = options.judge ?? judgeConversation;
  const models = modelsFor(mode, env, judgeMode);
  const limited = mode === "live" && models.provider === "openrouter" && !free;

  const caps = mode === "live"
    ? limited || free ? capsFromEnv(env) : { maxRunUsd: Infinity, maxWeekUsd: Infinity }
    : null;
  if (mode === "live") {
    if (!caps) {
      throw new Error("eval:live sin topes válidos (EVAL_MAX_RUN_USD / EVAL_MAX_WEEK_USD): no se ejecuta.");
    }
    if (!["openai", "anthropic", "openrouter", "groq", "cloudflare", "kilo", "gemini"].includes(models.provider)) {
      throw new Error("Proveedor no admitido para eval:live.");
    }
    const apiKey = google ? env.GEMINI_API_KEY : models.provider === "kilo" ? env.KILO_API_KEY :
      models.provider === "cloudflare" ? env.CLOUDFLARE_API_TOKEN :
      models.provider === "groq" ? env.GROQ_API_KEY :
      models.provider === "openrouter" ? env.OPENROUTER_API_KEY :
      models.provider === "openai" ? env.OPENAI_API_KEY : env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error(`eval:live requiere la clave del proveedor ${models.provider}.`);
    }
    if ((env.OPENAI_BASE_URL && env.OPENAI_BASE_URL.replace(/\/$/, "") !== "https://api.openai.com/v1") ||
        (env.ANTHROPIC_BASE_URL && env.ANTHROPIC_BASE_URL.replace(/\/$/, "") !== "https://api.anthropic.com/v1") ||
        (env.OPENROUTER_BASE_URL && env.OPENROUTER_BASE_URL.replace(/\/$/, "") !== "https://openrouter.ai/api/v1")) {
      throw new Error("eval:live no admite URLs personalizadas de proveedor.");
    }
  }

  const snapshot = env.EVAL_REAL_SETTINGS === "1" ? pilotSnapshot() : undefined;
  const manifest = buildManifest({
    models,
    catalog: snapshot?.offers ?? SENSES_OFFERS,
  });
  if(snapshot){
    const settings = snapshot.settings;
    manifest.promptHash = sha256(manifest.promptHash + JSON.stringify(settings));
    manifest.pilot = {settingsHash:sha256(JSON.stringify(settings)), offers:snapshot.offers.length,
      hours:settings.business_hours_v1?"configured":"default",disabledTools:settings.disabled_tools??"", payment:"redacted"};
  }

  const ledgerPath = path.join(outputDir, "ledger.json");
  const ledger = mode === "live" ? readLedger(ledgerPath, now) : [];
  // Preserve historical entries while excluding known non-OpenRouter runs.
  const routerLedger = ledger.filter(entry =>
    entry.model !== "openai/gpt-oss-120b" && entry.model !== "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
  const budget = mode === "live" && caps
    ? new EvalBudget({ runId, now, entries: limited ? routerLedger : [],
        maxRunUsd: limited || free ? caps.maxRunUsd : Infinity,
        maxWeekUsd: limited || free ? caps.maxWeekUsd : Infinity })
    : null;

  const gemini: GeminiUsage = { requests: {} };
  const results: ScenarioReport[] = [];
  const fallbackEvents: FreeFallbackEvent[] = [];
  const observed = budget ? new EvalBudget({ runId, now }) : null;
  if (budget) {
    const persist = () => { if (limited) writeLedger(ledgerPath, [
      ...ledger, budget.toEntry(manifest.models.generate, results.length),
    ], now); };
    globalThis.fetch = google ? geminiFetch(globalThis.fetch, path.join(outputDir, "gemini-quota.json"), gemini) : budgetFetch(budget, persist, globalThis.fetch, free, groq,
      cloudflare ? env.CLOUDFLARE_ACCOUNT_ID : undefined, limited, free && kiloOnly(env));
    if (free && !kiloOnly(env)) globalThis.fetch = freeFallbackFetch(globalThis.fetch, env.KILO_API_KEY!.trim(), fallbackEvents);
    budget.check();
  }
  const modeLatest = path.join(outputDir, `latest-${google ? "gemini" : free ? "free" : groq ? "groq" : cloudflare ? "cloudflare" : mode}.json`);
  const previous = selected.length ? null : readJson<EvalReport>(modeLatest);
  for (const scenario of scenarios) {
    // A budget stop leaves partial results: do not keep opening scenarios that
    // cannot spend anything.
    if (budget?.aborted || gemini.stopped) break;
    results.push(await runScenario({
      scenario, snapshot, mode, budget, observed, judgeMode, judge, gemini: google ? gemini : undefined, env: { ...env, LLM_PROVIDER: models.provider },
    }));
    if (free || google) {
      const progress = { runId, ...(google ? { gemini } : {}), manifest, planned: scenarios.map(s => s.id), scenarios: results, freeFallbacks: fallbackEvents };
      writeFileSync(path.join(outputDir, runId + ".partial.json"), JSON.stringify(progress, null, 2));
    }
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
      ? { ...budget.snapshot(), ...(free ? { weekSpentUsd: weekSpent(routerLedger, now) } : {}),
          ...(google ? { maxRunUsd: 0, maxWeekUsd: 0, aborted: !!gemini.stopped, abortReason: gemini.stopped ?? null } : !limited && !free ? { unbounded: true, maxRunUsd: 0, maxWeekUsd: 0 } : {}),
          observedUsd: google ? undefined : observed?.spentUsd, turns: observed?.turnCount ?? 0 }
      : {
          spentUsd: 0, maxRunUsd: 0, weekSpentUsd: 0, maxWeekUsd: 0,
          aborted: false, abortReason: null, turns: 0,
        },
    scenarios: results,
    ...(google ? { gemini } : {}),
    ...(free ? { freeFallbacks: fallbackEvents } : {}),
  };
  if (previous && previous.runId !== runId && previous.manifest) {
    report.comparison = compareReports(previous, report);
  }

  mkdirSync(outputDir, { recursive: true });
  const reportPath = path.join(outputDir, `${runId}.json`);
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  if ((free || google) && results.length) unlinkSync(path.join(outputDir, runId + ".partial.json"));
  if (!selected.length && !gemini.stopped) writeFileSync(modeLatest, JSON.stringify(report, null, 2));
  if (!selected.length && !free && !google) writeFileSync(path.join(outputDir, "latest.json"), JSON.stringify(report, null, 2));

  if (budget && limited) {
    const entry: BudgetEntry = budget.toEntry(report.manifest.models.generate, results.length);
    writeLedger(ledgerPath, [...ledger, entry], now);
  }

  return { report, gate: reportGate(report), reportPath };
}
