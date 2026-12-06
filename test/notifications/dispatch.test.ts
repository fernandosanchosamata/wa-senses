import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { Db } from "../../src/db/client";
import { SettingsRepo } from "../../src/db/settings";
import { ConversationsRepo } from "../../src/db/conversations";
import { TicketsRepo } from "../../src/db/tickets";
import { advanceCollection, emptyCollection } from "../../src/contacts/collection";
import { saveConfirmedContact } from "../../src/contacts/turn";
import { commercialHandoff } from "../../src/notifications/commercial";
import { NoticeStore } from "../../src/notifications/store";
import { retryNotice } from "../../src/notifications/retry";
import { handoffHumanTool } from "../../src/tools/handoffHuman";
let mf: Awaited<ReturnType<typeof createTestMiniflare>>, env:any, db:Db, id:string, leadId:string;
beforeAll(async()=>{mf=await createTestMiniflare();env={DB:await mf.getD1Database("DB"),BUSINESS_NAME:"Senses",BOT_TIER:"pro",DASHBOARD_BASE_URL:"https://dashboard.example",RESEND_API_KEY:"secret-email-key",TELEGRAM_BOT_TOKEN:"secret-telegram-token"};db=new Db(env.DB);});
afterAll(async()=>mf?.dispose());
afterEach(()=>vi.restoreAllMocks());
beforeEach(async()=>{
  await env.DB.exec("DELETE FROM notification_jobs; DELETE FROM notification_events; DELETE FROM tickets; DELETE FROM leads; DELETE FROM conversations; DELETE FROM settings;");
  id=(await new ConversationsRepo(db).getOrCreate("zernio","opaque::account")).id;
  const settings=new SettingsRepo(db);
  await settings.setMany({notice_email_enabled:"1",notice_email_to:"advisor@example.com",notice_email_from:"notices@example.com",notice_telegram_enabled:"0",notice_scope:"commercial",commercial_pause_minutes:"0"});
  let state=advanceCollection(emptyCollection(),"Quiero contratar orientación vocacional para mi hija. Me llamo Ana, mi correo es ana@example.com","zernio").state;
  state=advanceCollection(state,"sí","zernio").state;
  leadId=await saveConfirmedContact(env,id,"opaque::account",state);
});

it("creates one commercial ticket and sends Resend only once across repeated dispatches",async()=>{
  const fetch=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({id:"email-1"}),{status:200}));
  expect((await commercialHandoff(env,id,leadId)).accepted).toBe(true);
  expect((await commercialHandoff(env,id,leadId)).accepted).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url,args]=fetch.mock.calls[0];expect(url).toBe("https://api.resend.com/emails");
  const request=args as RequestInit;
  expect((request.headers as Record<string,string>)["Idempotency-Key"]).toBeTruthy();
  const payload=JSON.parse(String(request.body));expect(payload).toMatchObject({from:"notices@example.com",to:"advisor@example.com"});
  expect(payload.text).toContain("Ana");expect(payload.text).toContain("/admin/conversations?c=");
  expect(payload.text).not.toContain("historia clínica");
  expect((await new TicketsRepo(db).listOpen()).filter(t=>t.category==="commercial")).toHaveLength(1);
  expect((await new ConversationsRepo(db).getById(id))?.paused_until).toBeNull();
  const jobs=await new NoticeStore(db).jobs(`commercial:${leadId}`);expect(jobs[0].payload).not.toContain("secret-email-key");
});

it("records a provider rejection, lets the operator retry, and never repeats an accepted delivery",async()=>{
  const fetch=vi.spyOn(globalThis,"fetch").mockResolvedValueOnce(new Response("{}",{status:403})).mockResolvedValueOnce(new Response(JSON.stringify({id:"email-2"}),{status:200}));
  expect((await commercialHandoff(env,id,leadId)).accepted).toBe(false);
  expect((await new NoticeStore(db).jobs(`commercial:${leadId}`))[0]).toMatchObject({status:"failed",error:"HTTP 403"});
  expect((await retryNotice(env,`commercial:${leadId}`)).accepted).toBe(true);
  await retryNotice(env,`commercial:${leadId}`);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not retry ambiguous network results",async()=>{
  const fetch=vi.spyOn(globalThis,"fetch").mockRejectedValue(new Error("could contain token or destination"));
  expect((await commercialHandoff(env,id,leadId)).accepted).toBe(false);
  expect((await new NoticeStore(db).jobs(`commercial:${leadId}`))[0].status).toBe("unknown");
  await expect(retryNotice(env,`commercial:${leadId}`)).rejects.toThrow("desconocido");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("checks Telegram ok/message_id and keeps its result independent from email",async()=>{
  await new SettingsRepo(db).setMany({notice_telegram_enabled:"1",notice_telegram_chat:"12345"});
  vi.spyOn(globalThis,"fetch").mockImplementation(async url=>String(url).includes("telegram") ? new Response(JSON.stringify({ok:false}),{status:200}) : new Response(JSON.stringify({id:"email-3"}),{status:200}));
  const result=await commercialHandoff(env,id,leadId);
  expect(result.accepted).toBe(true);
  expect(result.outcomes.find(job=>job.channel==="telegram")?.status).toBe("failed");
  expect(result.outcomes.find(job=>job.channel==="email")?.status).toBe("sent");
});

it("pauses only if selected and accepted, without extending after repeated dispatch or human resume",async()=>{
  await new SettingsRepo(db).set("commercial_pause_minutes","60");
  vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({id:"email-4"}),{status:200}));
  const first=await commercialHandoff(env,id,leadId);
  expect(first.pausedUntil).toBeGreaterThan(Date.now());
  expect((await commercialHandoff(env,id,leadId)).pausedUntil).toBe(first.pausedUntil);
  await new ConversationsRepo(db).setPausedUntil(id,null);
  expect((await commercialHandoff(env,id,leadId)).pausedUntil).toBeNull();
});

it("does not pause when channels are missing, and rechecks authorization before a later send",async()=>{
  await new SettingsRepo(db).setMany({notice_email_enabled:"0",commercial_pause_minutes:"60"});
  const fetch=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({id:"unexpected"}),{status:200}));
  const result=await commercialHandoff(env,id,leadId);
  expect(result.accepted).toBe(false);expect(result.pausedUntil).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  await db.run("UPDATE conversations SET metadata=json_set(metadata,'$.contactCollection.consent',json('false')) WHERE id=?",[id]);
  await expect(retryNotice(env,`commercial:${leadId}`)).rejects.toThrow("autorización");
});

it("keeps human requests as tickets but suppresses external notices in commercial-only scope",async()=>{
  const fetch=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({id:"unexpected"}),{status:200}));
  const tool=handoffHumanTool(env,()=>id);
  const first:any=await tool.execute!({reason:"reclamo",summary:"pide asesor",category:"complaint"},{} as any);
  const second:any=await tool.execute!({reason:"reclamo",summary:"repite",category:"complaint"},{} as any);
  expect(second.ticketId).toBe(first.ticketId);expect(first.accepted).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
  await new SettingsRepo(db).set("notice_scope","all");
  fetch.mockResolvedValue(new Response(JSON.stringify({id:"support-mail"}),{status:200}));
  expect((await retryNotice(env,`support:${first.ticketId}`)).accepted).toBe(true);
});

it("keeps routine commercial work out of tickets and records an explicit human request separately",async()=>{
  const fetch=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({id:"commercial-mail"}),{status:200}));
  const first=await commercialHandoff(env,id,leadId);
  const next:any=await handoffHumanTool(env,()=>id).execute!({reason:"contratar",summary:"quiere asesor",category:"other"},{} as any);
  expect(first.ticketId).toBeNull();
  expect(next.ticketId).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await new TicketsRepo(db).listOpen()).toHaveLength(1);
});
