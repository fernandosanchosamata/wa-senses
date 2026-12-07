/**
 * Admin dashboard routes (Hono sub-app mounted at `/admin`).
 *
 * Auth is HTTP Basic Auth (owner override of the original magic-link plan):
 * every route is guarded by `adminAuth(env)`, which prompts the browser's
 * native Basic Auth dialog. Username is always "admin", password lives in the
 * `DASHBOARD_PASSWORD` secret. There are NO /login or /logout routes — Basic
 * Auth does not need them.
 *
 * Because the Basic Auth middleware needs the per-request `Env` (to read
 * `DASHBOARD_PASSWORD` from the binding), it is applied inside a wildcard
 * middleware that has access to `c.env` rather than at module-init time.
 */
import { parsePeerBots } from "./projects";
import { Hono } from "hono";
import { generateText } from "ai";
import { createModel, fallbackModel, llmCredentialValues } from "../llm/provider";
import { runLlmTurn } from "../llm/runTurn";
import { searchKbTool } from "../tools/searchKb";
import { catalogQueryTool } from "../tools/catalogQuery";
import { resolveAgentConfig } from "../settings-loader";
import { knowledgeForTurn } from "../llm/knowledge-context";
import { loadIdentityEnv, planIdentitySave } from "../identity";
import { checkOpenRouterModels } from "../llm/capabilities";
import { formatLlmError } from "../llm/errorDetail";
import {conversationWindow,appointmentDraft,isWhatsAppChannel,WHATSAPP_WINDOW_CLOSED} from '../commerce/window';
import { loadLlmOverrides } from "../settings-loader";
import { probeMessagesEndpoint } from "../http/egress";
import type { Env } from "../env";
import { adminAuth } from "./auth";
import { layout, renderUpgrade, renderBotStatus } from "./views/layout";
import { isPro } from "../config";
import { renderOverview } from "./views/overview";
import {
  renderInbox,
  renderInboxList,
  renderThreadLive,
  renderSuggestionBox,
} from "./views/conversations";
import { pickAdapter } from "../replies/sender";
import { channelLabel } from "../channels/labels";
import type { ChannelId } from "../channels/shared";
import { renderAgentePage, renderAgenteCanvas, renderNodeModal, toggleTool, toastOob } from "./views/agente";
import { renderKbList, renderKbEditor } from "./views/kb";
import { KbDocsRepo, indexDoc, removeDocVectors, reindexAll, MAX_DOC_CHARS } from "../kb/docs";
import { renderMejoras } from "./views/mejoras";
import { runFlywheel, getLessons, saveLessons } from "../flywheel/detect";
import { applySuggestion, dismissSuggestion } from "../flywheel/apply";
import { renderLeads, exportLeadsCsv } from "./views/leads";
import { renderTickets,renderTicketDialog,renderTicketContext } from "./views/tickets";
import { analyzeConversations } from "../insights/analyzer";
import { renderConfig } from "./views/config";
import { renderConexiones } from "./views/conexiones";
import { createHandoffTemplate, contentApprovalStatus } from "../handoff-template";
import { Db } from "../db/client";
import { LeadsRepo, type Lead } from "../db/leads";
import { TicketsRepo } from "../db/tickets";
import { ConversationsRepo } from "../db/conversations";
import { MessagesRepo } from "../db/messages";
import { CustomerFactsRepo } from "../db/facts";
import { prepareContactTurn } from "../contacts/turn";
import { advanceCollection, collectionInstructions } from "../contacts/collection";
import { ContactCollectionRepo } from "../contacts/repo";
import { loadNoticeConfig, planNoticeSave } from "../notifications/settings";
import { renderNotifications, type NoticeRow } from "./views/notifications";
import { retryNotice } from "../notifications/retry";
import { SettingsRepo, SETTING_KEYS, type SettingKey } from "../db/settings";
import { CONTROLS, levelToValue } from "./control-levels";
import { systemPromptFromEnv } from "../system-prompt";
import { renderBusinessContext } from "../businessContext";
import { DEFAULT_LOGO_DATA_URL } from "./brand";
import { commerceAdmin } from "./commerce-routes";
import { pipelineAdmin } from './pipeline-routes';
import { getAgentStub } from '../agentStub';

export const adminApp = new Hono<{ Bindings: Env }>();

// Endpoint público para el logo / favicon del panel
adminApp.get("/logo.png", () => {
  return new Response(decodeURIComponent(DEFAULT_LOGO_DATA_URL.split(",")[1]), {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=300",
    },
  });
});

// Guard every admin route with Basic Auth. The middleware factory needs the
// request-scoped Env to read DASHBOARD_PASSWORD, so build it per request here.
// DASHBOARD_PUBLIC="1" (wrangler.toml de esta instancia) apaga el guard —
// el panel es público a propósito (decisión de diseño de la instancia).
// Para volver a protegerlo: quitar esa var y redeploy.
adminApp.use("*", (c, next) => {
  if (c.env.DASHBOARD_PUBLIC === "1") return next();
  return adminAuth(c.env)(c, next);
});

// Request-local copy: never mutate the shared Worker environment.
adminApp.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.env = await loadIdentityEnv(c.env);
  await next();
});

// Gate de tier: el panel free ve el nav Pro bloqueado; si aun así navega a una
// ruta Pro (URL directa, bookmark, click al item bloqueado), servimos la página
// de upgrade en vez de la vista real. Los datos Pro nunca se exponen en free.
const PRO_GATE: Array<[string, string]> = [
  ["/admin/mejoras", "Mejoras"],
];
adminApp.use("*", async (c, next) => {
  if (isPro(c.env)) return next();
  const path = c.req.path;
  const hit = PRO_GATE.find(([pre]) => path === pre || path.startsWith(pre + "/"));
  if (hit) return c.html(renderUpgrade(c.env, hit[1]));
  return next();
});

// Página de upgrade (item bloqueado del nav apunta aquí).
adminApp.get("/upgrade", (c) => c.html(renderUpgrade(c.env)));

// Root → default tab.
adminApp.get("/", (c) => c.redirect("/admin/overview"));
adminApp.post('/maintenance/test-reset-agents',async c=>{
 const body=await c.req.json();
 if(body.confirmation!=='RESET_SENSES_TESTS_20261206'||!['snapshot','reset'].includes(body.action))return c.json({error:'invalid request'},400);
 const paused=await c.env.DB.prepare("SELECT value FROM settings WHERE key='bot_paused'").first<{value:string}>();
 if(paused?.value!=='1')return c.json({error:'bot must be paused'},409);
 const rows=await c.env.DB.prepare('SELECT channel,channel_user_id FROM conversations').all<{channel:string;channel_user_id:string}>();
 const agents=[];
 for(const row of rows.results){
  const result=await getAgentStub(c.env,`${row.channel}:${row.channel_user_id}`).temporaryTestReset(body.action);
  agents.push({channel:row.channel,channelUserId:row.channel_user_id,result});
 }
 return c.json({agents});
});

// Selector de proyectos (header): instancia actual + hermanas de PEER_BOTS.
adminApp.get("/projects", (c) =>
  c.json({ current: c.env.BOT_NAME ?? "Mi bot", peers: parsePeerBots(c.env) }),
);

adminApp.get('/bot-status', async c => {
  const paused = await new SettingsRepo(new Db(c.env.DB)).get(SETTING_KEYS.botPaused);
  return c.html(renderBotStatus(paused === '1'));
});

// --- Read-only tabs ---------------------------------------------------------

adminApp.get("/overview", async (c) => c.html(await renderOverview(c.env)));
adminApp.route('/commercial', commerceAdmin);
adminApp.route('/pipeline', pipelineAdmin);

// --- Conocimiento (KB editable, F4) -------------------------------------------

adminApp.get("/kb", async (c) =>
  c.html(
    await renderKbList(c.env, {
      saved: c.req.query("saved") === "1",
      contextSaved: c.req.query("context_saved") === "1",
      deleted: c.req.query("deleted") === "1",
      reindexed: c.req.query("reindexed") ?? undefined,
    }),
  ),
);

adminApp.get("/kb/new", (c) => c.html(renderKbEditor(null, c.env, c.req.header('HX-Request') === 'true')));

adminApp.post("/kb/context", async (c) => {
  const origin = c.req.header("Origin");
  if (origin && origin !== new URL(c.req.url).origin) return c.text("Origen no permitido", 403);
  const form = await c.req.formData();
  if (!form.has(SETTING_KEYS.businessContext)) return c.text("Falta el contexto del negocio", 400);
  await new SettingsRepo(new Db(c.env.DB)).set(
    SETTING_KEYS.businessContext, String(form.get(SETTING_KEYS.businessContext)).trim(),
  );
  if(c.req.header('HX-Request')==='true')return c.html('<span style="display:inline-block;padding:10px 14px;border-radius:8px;background:#ecfdf5;border:1px solid #86efac;color:#166534">✓ Contexto esencial guardado.</span>');
  return c.redirect("/admin/kb?context_saved=1#business-context");
});

// Authenticated, read-only diagnostic: real retrieval + configured model, no customer send.
adminApp.post("/kb/test", async (c) => {
  c.header("Cache-Control", "no-store");
  const origin = c.req.header("Origin");
  if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: "Origen no permitido" }, 403);
  const form = await c.req.formData();
  const query = String(form.get("query") || "").trim();
  if (query.length < 2 || query.length > 500) return c.json({ error: "Escribe una consulta de 2 a 500 caracteres" }, 400);
  let secrets: string[] = [];
  try {
    if (form.get("collection_preview") === "1") {
      const cfg = await resolveAgentConfig(c.env, ["captureLead"]);
      if (!cfg.enabledToolNames.includes("captureLead")) return c.json({ error: "Recopilación deshabilitada" }, 400);
      const raw = String(form.get("collection_inputs") || "[]");
      if (raw.length > 10000) return c.json({ error: "Demasiados datos de prueba" }, 400);
      const inputs: unknown = JSON.parse(raw);
      if (!Array.isArray(inputs) || inputs.length > 20 || inputs.some(text => typeof text !== "string" || text.length > 500)) return c.json({ error: "Usa hasta 20 respuestas de 500 caracteres" }, 400);
      const conversationId = String(form.get("conversation_id") || "").trim().slice(0,200);
      const conversation = await new ConversationsRepo(new Db(c.env.DB)).getById(conversationId);
      if (!conversation) return c.json({ error: "Conversación no encontrada" }, 404);
      const first = await prepareContactTurn(c.env, conversationId, query, conversation.channel, conversation.channel_user_id, false);
      const steps = [{ input: query, reply: first.reply ?? null, state: first.state }];
      let state = first.state;
      for (const text of inputs as string[]) {
        const decision = advanceCollection(state, text, conversation.channel);
        state = decision.state;
        steps.push({ input: text, reply: decision.reply ?? null, state });
      }
      return c.json({ preview: true, writes: false, steps });
    }
    const tools: Record<string, any> = { searchKb: searchKbTool(c.env) };
    if (isPro(c.env)) tools.catalogQuery = catalogQueryTool(c.env);
    const cfg = await resolveAgentConfig(c.env, Object.keys(tools));
    secrets = llmCredentialValues(c.env, cfg.llm);
    const calls: { tool: string; input: unknown; result: unknown }[] = [];
    const enabled = Object.fromEntries(Object.entries(tools).filter(([name]) => cfg.enabledToolNames.includes(name)).map(([name, tool]) => [name, { ...tool, execute: async (input: unknown, options: unknown) => {
      const result = await tool.execute(input, options);
      calls.push({ tool: name, input, result });
      return result;
    } }]));
    const selected = createModel(c.env, "fast", cfg.llm);
    if (selected.provider === "openrouter") await checkOpenRouterModels([selected.modelId]);
    const conversationId = String(form.get("conversation_id") || "").trim().slice(0, 200);
    const history = conversationId ? await new MessagesRepo(new Db(c.env.DB)).lastN(conversationId, 20) : [];
    const knowledge = await knowledgeForTurn(c.env, query, cfg.enabledToolNames.includes("searchKb"), history);
    if (knowledge) calls.push({ tool: "searchKb", input: { query: knowledge.query, automatic: true }, result: knowledge.result });
    const messages = history.filter(m => m.content.trim()).map(m => ({ role: m.role === "owner" ? "assistant" : m.role === "tool" ? "user" : m.role, content: m.content }));
    messages.push({ role: "user", content: query });
    const system = [{ role: "system", content: cfg.systemPrompt }, ...(knowledge ? [{ role: "system", content: knowledge.system }] : [])];
    const collection = conversationId ? await new ContactCollectionRepo(new Db(c.env.DB)).get(conversationId) : undefined;
    if (collection && (collection.mode !== "idle" || collection.fields.name?.confirmed)) system.push({ role: "system", content: collectionInstructions(collection) });
    let memoryCount = 0;
    if (conversationId) {
      try {
        const facts = (await new CustomerFactsRepo(new Db(c.env.DB)).forConversation(conversationId, 8)).filter(f =>
          !(/^Se llama /i.test(f.fact) && (collection?.fields.name?.confirmed || collection?.nameRejected)));
        memoryCount = facts.length;
        if (facts.length) system.push({ role: "system", content: `<cliente>\nLo que ya sabes de este cliente (de conversaciones pasadas):\n${facts.map(f => `- ${f.fact}`).join("\n")}\n</cliente>` });
      } catch { /* Memory is optional, matching the agent's behavior. */ }
    }
    const result = await runLlmTurn({ model: selected.model, system, messages, tools: enabled,
      stopWhen: ({ steps }) => steps.length >= 6, timeoutMs: cfg.llm.timeoutMs, secretValues: secrets });
    return c.json({ provider: selected.provider, model: selected.modelId, response: result.text, calls, context: { historyCount: history.length, memoryCount } });
  } catch (error) {
    return c.json({ error: formatLlmError(error, secrets).slice(0, 280) }, 400);
  }
});

adminApp.get("/kb/:id/edit", async (c) => {
  const doc = await new KbDocsRepo(new Db(c.env.DB)).getById(c.req.param("id"));
  if (!doc) return c.req.header('HX-Request') === 'true' ? c.text('El documento ya no existe. Actualiza la lista.',404) : c.redirect("/admin/kb");
  return c.html(renderKbEditor(doc, c.env, c.req.header('HX-Request') === 'true'));
});

// Save = persist in D1 + index into Vectorize immediately (stale vectors for
// the doc are blanket-deleted first), so searchKb uses it on the next message.
adminApp.post("/kb/save", async (c) => {
  const origin = c.req.header('Origin');
  if (origin && origin !== new URL(c.req.url).origin) return c.text('Origen no permitido',403);
  const form = await c.req.formData();
  const title = String(form.get("title") ?? "").trim().slice(0, 200);
  const content = String(form.get("content") ?? "").trim();
  if (content.length > MAX_DOC_CHARS) return c.text(`El documento supera el máximo de ${MAX_DOC_CHARS} caracteres. Divide el contenido en varios documentos.`, 400);
  if (!title || !content) return c.text('Completa el título y el contenido del documento.',400);

  const id = String(form.get("id") ?? "").trim() || crypto.randomUUID();
  const repo = new KbDocsRepo(new Db(c.env.DB));
  await repo.upsert({ id, title, content });
  const doc = (await repo.getById(id))!;
  try {
    await indexDoc(c.env, doc);
  } catch {
    const message='El documento se guardó, pero no se pudo actualizar el índice del asistente. Pulsa Guardar e indexar para volver a intentarlo.';
    if (c.req.header('HX-Request') === 'true') {
      c.header('HX-Trigger-After-Swap','kb-updated');
      return c.html(renderKbEditor(doc,c.env,true,false,message));
    }
    return c.text(message,503);
  }
  if (c.req.header('HX-Request') === 'true') {
    c.header('HX-Trigger-After-Swap','kb-updated');
    return c.html(renderKbEditor(doc,c.env,true,true));
  }
  return c.redirect("/admin/kb?saved=1");
});

adminApp.post("/kb/:id/delete", async (c) => {
  const origin = c.req.header('Origin');
  if (origin && origin !== new URL(c.req.url).origin) return c.text('Origen no permitido',403);
  const id = c.req.param("id");
  await new KbDocsRepo(new Db(c.env.DB)).delete(id);
  await removeDocVectors(c.env, id);
  if (c.req.header('HX-Request') === 'true') {
    c.header('HX-Trigger-After-Swap','kb-updated');
    return c.html('');
  }
  return c.redirect("/admin/kb?deleted=1");
});

// Global reindex: repo fixtures + every dashboard doc.
adminApp.post("/kb/reindex", async (c) => {
  const r = await reindexAll(c.env);
  return c.redirect(`/admin/kb?reindexed=${r.indexed}`);
});

// --- Handoff: plantilla HSM del aviso al dueño ---------------------------------

// Setup one-shot: crea la plantilla en la Content API de Twilio, la somete a
// aprobación de WhatsApp (UTILITY) y guarda el ContentSid en settings —
// notifyOwner la usa como fallback del secret, sin pasos manuales.
adminApp.post("/handoff/template/setup", async (c) => {
  const r = await createHandoffTemplate(c.env);
  if ("error" in r) return c.json(r, 502);
  await new SettingsRepo(new Db(c.env.DB)).set(SETTING_KEYS.twilioHandoffContentSid, r.sid);
  return c.json(r);
});

// Estado de aprobación de la plantilla del handoff (approved | pending | …).
adminApp.get("/handoff/template/status", async (c) => {
  const sid =
    c.env.TWILIO_HANDOFF_CONTENT_SID ||
    (await new SettingsRepo(new Db(c.env.DB)).get(SETTING_KEYS.twilioHandoffContentSid));
  if (!sid) return c.json({ error: "sin plantilla — corre el setup primero" }, 404);
  const r = await contentApprovalStatus(c.env, sid);
  return c.json({ sid, ...r });
});

// --- Mejoras (flywheel, F5) ----------------------------------------------------

adminApp.get("/mejoras", async (c) =>
  c.html(
    await renderMejoras(c.env, {
      found: c.req.query("found") ?? undefined,
      applied: c.req.query("applied") === "1",
      dismissed: c.req.query("dismissed") === "1",
    }),
  ),
);

// Run the detectors on demand (they also run nightly from scheduled()).
adminApp.post("/mejoras/run", async (c) => {
  const r = await runFlywheel(c.env);
  return c.redirect(`/admin/mejoras?found=${r.created}`);
});

adminApp.post("/mejoras/:id/apply", async (c) => {
  const ok = await applySuggestion(c.env, c.req.param("id"));
  return c.redirect(ok ? "/admin/mejoras?applied=1" : "/admin/mejoras");
});

adminApp.post("/mejoras/:id/dismiss", async (c) => {
  const ok = await dismissSuggestion(c.env, c.req.param("id"));
  return c.redirect(ok ? "/admin/mejoras?dismissed=1" : "/admin/mejoras");
});

// Autonomía del flywheel: manual (default) o copiloto (auto-aplica lo seguro
// en el cron nocturno — KB sin huecos y lecciones; lo delicado sigue en cola).
adminApp.post("/mejoras/autonomy", async (c) => {
  const form = await c.req.formData();
  const level = String(form.get("level") ?? "manual") === "copilot" ? "copilot" : "manual";
  await new SettingsRepo(new Db(c.env.DB)).set(SETTING_KEYS.autonomyLevel, level);
  return c.redirect("/admin/mejoras");
});

// Remove one lesson from the prompt (the ✕ next to each active lesson).
adminApp.post("/mejoras/lessons/remove", async (c) => {
  const form = await c.req.formData();
  const lesson = String(form.get("lesson") ?? "");
  const lessons = (await getLessons(c.env)).filter((l) => l !== lesson);
  await saveLessons(c.env, lessons);
  return c.redirect("/admin/mejoras");
});

// Inbox (F1): two-pane view. ?c=<id> selects the thread; ?f/?q filter the list.
adminApp.get("/conversations", async (c) =>
  c.html(
    await renderInbox(c.env, {
      search: c.req.query("q"),
      filter: c.req.query("f"),
      selectedId: c.req.query("c"),
      draftPaymentId:c.req.query('draft'),
    }),
  ),
);

// HTMX fragments (polled): left list every 10s, thread every 5s. Registered
// before /conversations/:id so the static segments win the match.
adminApp.get("/conversations/list-fragment", async (c) =>
  c.html(
    await renderInboxList(c.env, {
      search: c.req.query("q"),
      filter: c.req.query("f"),
      selectedId: c.req.query("c"),
    }),
  ),
);

adminApp.get("/conversations/thread/:id", async (c) =>
  c.html(await renderThreadLive(c.env, c.req.param("id"))),
);

// Old detail URLs (linked from Insights, notifications, etc.) → inbox selection.
adminApp.get("/conversations/:id", (c) =>
  c.redirect(`/admin/conversations?c=${encodeURIComponent(c.req.param("id"))}`),
);

// "Mi Agente": n8n-style canvas of how the bot works. The canvas fragment is
// polled by HTMX every 15s (live activity pulse); node panels load on click.
adminApp.get("/agente", async (c) => c.html(await renderAgentePage(c.env)));

adminApp.get("/agente/canvas", async (c) => c.html(await renderAgenteCanvas(c.env)));

adminApp.get("/agente/node/:id", async (c) =>
  c.html(await renderNodeModal(c.env, c.req.param("id"))),
);

// Save a node's config from its modal. Writes the relevant settings (with
// clamps), re-renders the modal with a saved banner + toast, and fires the
// `canvas-refresh` event so the diagram updates immediately.
adminApp.post("/agente/node/:id/save", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData();
  const repo = new SettingsRepo(new Db(c.env.DB));

  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
  const num = (key: string): number | null => {
    const raw = form.get(key);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };

  if (id === "buffer") {
    const s = num("buffer_seconds");
    if (s !== null) await repo.set(SETTING_KEYS.bufferSeconds, String(Math.round(clamp(s, 1, 60))));
  } else if (id === "reply") {
    const chunks = num("max_chunks");
    if (chunks !== null) await repo.set(SETTING_KEYS.maxChunks, String(Math.round(clamp(chunks, 1, 5))));
    const delayS = num("inter_chunk_delay_s");
    if (delayS !== null)
      await repo.set(SETTING_KEYS.interChunkDelayMs, String(Math.round(clamp(delayS, 0, 5) * 1000)));
  } else if (id === "model") {
    const m = String(form.get("model_override") ?? "");
    if (m === "auto" || m === "haiku" || m === "sonnet") await repo.set(SETTING_KEYS.modelOverride, m);
    const t = num("temperature");
    if (t !== null) await repo.set(SETTING_KEYS.temperature, String(clamp(t, 0, 1)));
  } else if (id === "brain") {
    // Three sub-actions share the brain modal: reset-to-auto, pause toggle,
    // and saving the manual prompt. Checked in that priority order.
    if (String(form.get("action") ?? "") === "reset") {
      await repo.set(SETTING_KEYS.systemPromptOverride, "");
    } else if (form.get("bot_paused") !== null) {
      await repo.set(SETTING_KEYS.botPaused, String(form.get("bot_paused")) === "1" ? "1" : "0");
    } else if (form.get("custom_instructions") !== null) {
      return c.text('Edita estas indicaciones en Configuración → Preferencias de atención.',409);
    } else if (form.get("system_prompt_override") !== null) {
      await repo.set(SETTING_KEYS.systemPromptOverride, String(form.get("system_prompt_override")).trim());
    }
  } else {
    return c.text("Nodo desconocido", 404);
  }

  c.header("HX-Trigger", "canvas-refresh");
  const status = id === 'brain' && form.has('bot_paused')
    ? renderBotStatus((await repo.get(SETTING_KEYS.botPaused)) === '1', true) : '';
  return c.html((await renderNodeModal(c.env, id, true)) + toastOob("✓ Guardado") + status);
});

// Toggle a tool on/off (settings.disabled_tools). Returns the refreshed modal;
// the canvas badge updates via the canvas-refresh event.
adminApp.post("/agente/tools/:name/toggle", async (c) => {
  const name = c.req.param("name");
  const ok = await toggleTool(c.env, name);
  if (!ok) return c.text("Tool no encontrada", 404);
  c.header("HX-Trigger", "canvas-refresh");
  return c.html((await renderNodeModal(c.env, `tool:${name}`, true)) + toastOob("✓ Guardado"));
});

adminApp.get("/leads", async (c) => c.html(await renderLeads(c.env)));

adminApp.get("/tickets", async (c) => c.html(await renderTickets(c.env)));

// Conexiones: mapa de canales con estado verde/gris (paso 4 del onboarding).
adminApp.get("/conexiones", (c) => c.html(renderConexiones(c.env)));

adminApp.get("/notifications",async c=>{
  const rows = await new Db(c.env.DB).all<NoticeRow>("SELECT j.event_id,e.kind,j.channel,j.status,j.error,j.updated_at,e.conversation_id FROM notification_jobs j JOIN notification_events e ON e.id=j.event_id ORDER BY j.updated_at DESC LIMIT 50");
  return c.html(renderNotifications(c.env,await loadNoticeConfig(c.env),rows,c.req.query("message") || "",c.req.header('HX-Request')==='true'));
});
adminApp.post("/notifications/settings",async c=>{
  const origin=c.req.header("Origin"); if(origin && origin!==new URL(c.req.url).origin) return c.text("Origen no permitido",403);
  let values:Record<string,string>;
  try{ values=planNoticeSave(await c.req.formData()); }catch(error){return c.text((error as Error).message,400);}
  try{await new SettingsRepo(new Db(c.env.DB)).setMany(values);}catch{return c.text("No se pudo guardar. La configuración anterior se conserva.",500);}
  return c.redirect("/admin/notifications?message="+encodeURIComponent("Configuración guardada. No se enviaron mensajes al guardar."));
});
adminApp.post("/notifications/retry/:id",async c=>{
  const origin=c.req.header("Origin"); if(origin && origin!==new URL(c.req.url).origin) return c.text("Origen no permitido",403);
  try{
    const result=await retryNotice(c.env,c.req.param("id"));
    return c.redirect("/admin/notifications?message="+encodeURIComponent(result.accepted ? "Resultado actualizado: al menos un canal tiene un aviso aceptado. Revisa cada canal; no confirma entrega ni lectura.":"No se confirmó el envío. Revisa los estados y la configuración."));
  }catch(error){return c.text((error as Error).message,400);}
});
adminApp.get("/config", async (c) => {
  c.header("Cache-Control", "no-store");
  const settings = await new SettingsRepo(new Db(c.env.DB)).all();
  const saved = c.req.query("saved") === "1";
  return c.html(renderConfig(c.env, settings, saved, c.req.query("llmtest")));
});

// Save the control panel. Card selections are mapped from the picked option
// (value or label) back to the value we persist via `levelToValue`; free-text
// fields are stored verbatim (trimmed). Empty/absent => default at load time.
adminApp.post("/config/identity", async (c) => {
  c.header("Cache-Control", "no-store");
  const origin = c.req.header("Origin");
  if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: "Origen no permitido" }, 403);
  const form = await c.req.formData();
  if (![SETTING_KEYS.businessName, SETTING_KEYS.botName, SETTING_KEYS.businessTimeZone].every(key => form.has(key))) return c.json({ error: "Completa los tres campos de identidad" }, 400);
  let updates: Record<string,string>;
  try { updates = planIdentitySave(form); } catch (error) { return c.json({ error: (error as Error).message }, 400); }
  try { await new SettingsRepo(new Db(c.env.DB)).setMany(updates); }
  catch { return c.json({ error: "No se pudo guardar la identidad. Los valores anteriores se conservan." }, 500); }
  return c.json({ ok: true });
});

adminApp.post("/config", async (c) => {
  const origin = c.req.header("Origin");
  if (origin && origin !== new URL(c.req.url).origin) return c.text("Origen no permitido", 403);
  const form = await c.req.formData();
  const section=String(form.get('config_section')??'');
  if(section){
    const fields:Record<string,string[]>={
      identity:[SETTING_KEYS.businessName,SETTING_KEYS.botName,SETTING_KEYS.businessTimeZone],
      payments:['commercial_payment_instructions','commercial_payment_recipient'],
      safety:['senses_safety_message'],
      behavior:[SETTING_KEYS.tone,SETTING_KEYS.bufferSeconds,SETTING_KEYS.maxChunks,SETTING_KEYS.botPaused],
      general:[SETTING_KEYS.escalationKeywords],
      preferences:[SETTING_KEYS.customInstructions],
    };
    if(!fields[section]||Array.from(form.keys()).some(key=>key!=='config_section'&&!fields[section].includes(key)))return c.text('Los campos no corresponden a esta sección.',400);
    const required=section==='behavior'?[]:fields[section];
    if(required.some(key=>!form.has(key)))return c.text('Completa los campos de esta sección.',400);
  }
  const repo = new SettingsRepo(new Db(c.env.DB));
  c.header("Cache-Control", "no-store");
  let identityUpdates: Record<string,string>;
  try { identityUpdates = planIdentitySave(form); } catch (error) { return c.text((error as Error).message, 400); }
  if (Array.from(form.keys()).some(key => key.startsWith("llm_") || key === SETTING_KEYS.modelOverride)) {
    return c.text("La IA se configura durante la instalacion, fuera del panel.", 400);
  }

  const updates:Record<string,string>={...identityUpdates};
  if(form.has(SETTING_KEYS.customInstructions)){
    const instructions=String(form.get(SETTING_KEYS.customInstructions)??'').trim();
    if(instructions.length>12000)return c.text('Las indicaciones admiten un máximo de 12000 caracteres.',400);
    updates[SETTING_KEYS.customInstructions]=instructions;
  }
  for(const key of ['commercial_payment_instructions','commercial_payment_recipient','senses_safety_message']){
    if(!form.has(key))continue;
    const value=String(form.get(key)??'').trim();
    if(value.length>12000)return c.text('Los datos de pago y seguridad admiten un máximo de 12000 caracteres por campo.',400);
    updates[key]=value;
  }

  // Validate all submitted values before saving the page atomically.
  for (const key of Object.keys(CONTROLS)) {
    const picked = form.get(key);
    if (picked === null) continue; // control not submitted — leave as-is
    const value = levelToValue(key, String(picked));
    if (value !== null) updates[key]=value;
  }

  // Free-text controls (stored verbatim, trimmed).
  const textKeys: SettingKey[] = [
    SETTING_KEYS.businessContext,
    SETTING_KEYS.systemPromptOverride,
    SETTING_KEYS.escalationKeywords,
  ];
  for (const key of textKeys) {
    const raw = form.get(key);
    if (raw === null) continue;
    updates[key]=String(raw).trim();
  }

  try {
    await repo.setMany(updates);
  } catch {
    return c.text("No se pudo guardar la configuracion. Intenta de nuevo.", 500);
  }

  if(section&&c.req.header('HX-Request')==='true')return c.html('<span style="color:#166534">✓ Guardado correctamente.</span>');
  if (c.req.header("Accept")?.includes("application/json")) return c.json({ ok: true });
  return c.redirect("/admin/config?saved=1");
});

// --- CSV export -------------------------------------------------------------

adminApp.get("/leads/export.csv", async (c) => {
  const csv = await exportLeadsCsv(c.env);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${Date.now()}.csv"`,
    },
  });
});

// --- Mutating actions (HTMX / plain form posts) -----------------------------

const LEAD_STATUSES: ReadonlyArray<Lead["status"]> = ["new", "contacted", "sold", "lost"];

// Mark a lead's status (nuevo / contactado / vendido / perdido).
adminApp.post("/leads/:id/status", async (c) => {
  const form = await c.req.formData();
  const raw = String(form.get("status") ?? "new");
  const status: Lead["status"] = (LEAD_STATUSES as readonly string[]).includes(raw)
    ? (raw as Lead["status"])
    : "new";
  const leads = new LeadsRepo(new Db(c.env.DB));
  await leads.setStatus(c.req.param("id"), status);
  return c.redirect("/admin/leads");
});

// Resolve a support ticket.
adminApp.get('/tickets/:id/dialog',async c=>{
  const ticket=await new TicketsRepo(new Db(c.env.DB)).getById(c.req.param('id'));
  if(!ticket||ticket.status==='resolved')return c.text('Ticket no disponible',404);
  return c.html(await renderTicketDialog(c.env,ticket));
});
adminApp.post('/tickets/:id/summary',async c=>{
  const origin=c.req.header('Origin');if(origin&&origin!==new URL(c.req.url).origin)return c.text('Origen no permitido',403);
  const db=new Db(c.env.DB),ticket=await new TicketsRepo(db).getById(c.req.param('id'));
  if(!ticket||ticket.status==='resolved'||!ticket.conversation_id)return c.text('Ticket no disponible',404);
  // The conversation is derived exclusively from the authenticated ticket, never from browser input.
  try{
    const result=await analyzeConversations(c.env,{conversationId:ticket.conversation_id,limit:1});
    return c.html(await renderTicketContext(c.env,ticket,result.errors?'No se pudo generar el análisis. Puedes volver a intentarlo.':result.analyzed?'Resumen generado.':'Si aún no aparece un resumen, otra solicitud puede estar generándolo o faltan mensajes para analizar.'));
  }catch{
    return c.html(await renderTicketContext(c.env,ticket,'No se pudo generar el análisis. Puedes volver a intentarlo.'));
  }
});
adminApp.post("/tickets/:id/resolve", async (c) => {
  const origin=c.req.header('Origin');if(origin&&origin!==new URL(c.req.url).origin)return c.text('Origen no permitido',403);
  const form = await c.req.formData();
  const resolvedBy = String(form.get("resolved_by") ?? c.env.OWNER_EMAIL ?? "admin").trim() || "admin";
  const tickets = new TicketsRepo(new Db(c.env.DB));
  const ticket=await tickets.getById(c.req.param('id'));
  if(!ticket)return c.text('Ticket no encontrado',404);
  if(form.get('contacted')!=='yes')return c.text('Confirma que contactaste al cliente y atendiste la situación.',400);
  if(!String(form.get('resolved_by')??'').trim()||resolvedBy.length>100)return c.text('Indica el responsable (máximo 100 caracteres).',400);
  await tickets.resolve(c.req.param("id"), resolvedBy);
  return c.redirect("/admin/tickets");
});

// --- Inbox actions (F1) -------------------------------------------------------

/** Owner takes over for this long after replying/pausing from the dashboard. */
const TAKEOVER_MS = 60 * 60 * 1000;

// Reply AS A HUMAN from the dashboard: sends through the conversation's channel
// adapter (Twilio/Telegram/Meta/ManyChat), persists the message as role=owner,
// and pauses the bot (owner takeover — same behavior as isOwnerMessage in the
// agent). Returns a status line for #send-status plus an out-of-band swap that
// refreshes #thread-live instantly. X-Sent: 1 tells the composer to reset.
adminApp.post("/conversations/:id/reply", async (c) => {
  const id = c.req.param("id");
  const form = await c.req.formData().catch(() => null);
  const text = String(form?.get("text") ?? "").trim();
  if (!text) return c.html(`<span class="text-stone-400">Escribe un mensaje primero.</span>`);

  const db = new Db(c.env.DB);
  const convs = new ConversationsRepo(db);
  const conv = await convs.getById(id);
  if (!conv) return c.html(`<span class="text-red-600">✗ Conversación no encontrada.</span>`);

  if(isWhatsAppChannel(conv.channel)&&!(await conversationWindow(db,id)).open)return c.html(`<span class="text-red-600">${escapeHtml(WHATSAPP_WINDOW_CLOSED)} El mensaje no se envió.</span>`);
  const draftPaymentId=String(form?.get('draft_payment_id')??'');
  const draft=appointmentDraft(conv.metadata);
  if(draftPaymentId&&draft?.paymentId!==draftPaymentId)return c.html('<span class="text-red-600">El borrador cambió. Abre el mensaje preparado desde el pipeline.</span>');
  if(draftPaymentId&&draft?.paymentId===draftPaymentId&&draft.sentAt)return c.html('<span class="text-stone-400">Esta confirmación ya fue enviada. Actualiza la conversación.</span>');

  try {
    const adapter = pickAdapter(conv.channel as ChannelId);
    await adapter.sendReply(
      {
        channel: conv.channel as ChannelId,
        channelUserId: conv.channel_user_id,
        chunks: [text],
        interChunkDelayMs: 0,
      },
      c.env,
    );
  } catch (e) {
    // Nothing persisted on failure: the customer never got the message.
    const msg = e instanceof Error ? e.message : String(e);
    return c.html(`<span class="text-red-600">✗ No se pudo enviar: ${escapeHtml(msg)}</span>`);
  }

  const msgs = new MessagesRepo(db);
  await msgs.append(id, "owner", text,{toolCalls:draftPaymentId?[{toolName:'appointmentConfirmation',paymentId:draftPaymentId}]:undefined});
  if(draftPaymentId&&draft?.paymentId===draftPaymentId)await db.run("UPDATE conversations SET metadata=json_set(metadata,'$.appointmentConfirmationDraft.sentAt',?) WHERE id=? AND json_extract(metadata,'$.appointmentConfirmationDraft.paymentId')=?",[Date.now(),id,draftPaymentId]);
  await convs.touchLastMessage(id);
  await convs.setPausedUntil(id, Date.now() + TAKEOVER_MS);

  c.header("X-Sent", "1");
  return c.html(
    `<span class="text-emerald-600">✓ Enviado por ${escapeHtml(channelLabel(conv.channel))}</span>` +
      `<div id="thread-live" hx-swap-oob="innerHTML">${await renderThreadLive(c.env, id)}</div>`,
  );
});

// Pause the bot in this conversation without sending anything (owner wants the
// customer for themselves). Returns the refreshed thread fragment.
adminApp.post("/conversations/:id/pause", async (c) => {
  const id = c.req.param("id");
  const convs = new ConversationsRepo(new Db(c.env.DB));
  await convs.setPausedUntil(id, Date.now() + TAKEOVER_MS);
  return c.html(await renderThreadLive(c.env, id));
});

// Return a paused conversation back to the bot. Clears paused_until AND appends
// an owner-authored summary of the human handoff to the message history, so the
// bot resumes with context about what the owner already resolved.
adminApp.post("/conversations/:id/resume", async (c) => {
  const id = c.req.param("id");
  const convs = new ConversationsRepo(new Db(c.env.DB));
  await convs.setPausedUntil(id, null);
  // Insert a system-style owner note summarizing the human handoff so the bot
  // has context when it picks the conversation back up. The summary field is
  // optional, so tolerate a request with no form body (formData() throws on an
  // empty/no-content-type body).
  //
  // Devolver el bot NO depende de mandar el formulario: la barra lo hace en el
  // PRIMER clic. El cuadro que se abre después es opcional —sirve para contarle
  // al bot algo que pasó fuera del chat— y se puede cerrar sin enviar nada.
  //
  // Por eso, cuando la petición viene de HTMX y sin nota se responde vacío:
  // redibujar el hilo cerraría ese cuadro a media frase.
  //
  // Y la nota se guarda SOLO si de verdad se escribió algo: antes se metía una
  // de oficio y en el chat aparecía un mensaje que nadie había escrito.
  const form = await c.req.formData().catch(() => null);
  const summary = String(form?.get("summary") ?? "").trim();
  if (summary) {
    const msgs = new MessagesRepo(new Db(c.env.DB));
    await msgs.append(id, "owner", summary);
  }
  if (c.req.header("HX-Request") && !summary) return c.body(null, 204);
  return c.redirect(`/admin/conversations?c=${encodeURIComponent(id)}`);
});

// --- Co-pilot (HTMX-driven suggestion) --------------------------------------

/** Escape untrusted text (LLM output) before interpolating into an HTML fragment. */
function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!),
  );
}

// "Suggest Reply": call Anthropic with the recent conversation history + the
// business context and return ONE short message the owner can copy/paste (or
// send manually via WhatsApp). It does NOT send anything to the customer — it
// only returns an HTML fragment for HTMX to swap into the suggestion area.
//
// Auth: already enforced by the wildcard Basic Auth middleware above, so there
// is no per-route auth check here (no magic-link `requireAuth`).
adminApp.post("/conversations/:id/suggest", async (c) => {
  const msgs = new MessagesRepo(new Db(c.env.DB));
  const history = await msgs.lastN(c.req.param("id"), 20);
  const { model } = createModel(c.env, "fast", await loadLlmOverrides(c.env));
  const aiMessages = history.map((m) => ({
    role: (m.role === "tool" ? "user" : m.role === "owner" ? "assistant" : m.role) as
      | "user"
      | "assistant",
    content: m.content,
  }));
  aiMessages.push({
    role: "user",
    content:
      "Eres asistente del dueño. Sugiere UN solo mensaje corto en español que el dueño podría enviar al cliente para resolver la última consulta. NO incluyas preámbulo, solo la frase a copy/paste.",
  });
  const sys = systemPromptFromEnv(c.env, [], renderBusinessContext());
  const result = await generateText({
    model,
    system: sys,
    messages: aiMessages,
  });
  // HTMX swaps this into #suggestion-box; the "Usar" button fills the composer.
  return c.html(renderSuggestionBox(result.text));
});

// --- Fallback ---------------------------------------------------------------

adminApp.notFound((c) =>
  c.html(
    layout({
      title: "No encontrado",
      activeTab: "overview",
      body: "<p class='text-stone-500'>Página no encontrada.</p>",
    }),
    404,
  ),
);
