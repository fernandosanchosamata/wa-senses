import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("agents", () => ({ Agent: class {} }));
vi.mock("../src/llm/runTurn", () => ({ runLlmTurn: vi.fn(async () => ({ text: "2" })) }));
import { runLlmTurn } from "../src/llm/runTurn";
import { adminApp } from "../src/admin/routes";
import { createTestMiniflare } from "./helpers/miniflareSetup";
import { Db } from "../src/db/client";
import { SettingsRepo } from "../src/db/settings";
import { ConversationsRepo } from "../src/db/conversations";
import { ContactCollectionRepo } from "../src/contacts/repo";
import { emptyCollection } from "../src/contacts/collection";

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let repo: SettingsRepo;
let env: any;
const headers = { Authorization: "Basic " + btoa("admin:test-password") };
beforeAll(async () => {
  mf = await createTestMiniflare();
  const DB = await mf.getD1Database("DB");
  repo = new SettingsRepo(new Db(DB as any));
  env = { DB, BOT_TIER: "pro", BOT_NAME: "Test", BUSINESS_NAME: "Test", BOT_LANGUAGE: "es", DASHBOARD_PASSWORD: "test-password", LLM_PROVIDER: "google", GOOGLE_API_KEY: "environment-google" };
});
afterAll(async () => mf?.dispose());
beforeEach(async () => {
  await env.DB.exec("DROP TRIGGER IF EXISTS fail_llm_save");
  await env.DB.exec("DELETE FROM settings");
});
const post = (values: Record<string,string>, auth = headers) => adminApp.request("https://test/config", { method: "POST", headers: auth, body: new URLSearchParams(values) }, env);
const selection = { llm_provider: "google", llm_model: "gemini-flash-lite-latest", llm_fallback_provider: "none" };

describe("authenticated LLM settings HTTP routes", () => {
  it("saves notification preferences without sending and protects them from cross-site writes",async()=>{
    const values={notice_email_enabled:"1",notice_email_to:"advisor@example.com",notice_email_from:"notices@example.com",notice_telegram_chat:"",notice_scope:"commercial",commercial_pause_minutes:"0"};
    const send=vi.spyOn(globalThis,"fetch");
    const request=(auth:Record<string,string>)=>adminApp.request("https://test/notifications/settings",{method:"POST",headers:auth,body:new URLSearchParams(values)},env);
    expect((await request({})).status).toBe(401);
    expect((await request({...headers,Origin:"https://other.example"})).status).toBe(403);
    expect((await request(headers)).status).toBe(302);
    expect(await repo.get("notice_email_to")).toBe("advisor@example.com");
    const page=await adminApp.request("https://test/notifications",{headers},env);
    expect(page.status).toBe(200);expect(await page.text()).toContain("advisor@example.com");
    expect(send).not.toHaveBeenCalled();send.mockRestore();
  });
  it("uses the confirmed current name instead of an old name memory in model diagnostics", async () => {
    const db = new Db(env.DB);
    const conv = await new ConversationsRepo(db).getOrCreate("zernio", "corrected-name::account");
    const state = emptyCollection(); state.managed = true;
    state.fields.name = { value: "Ana", source: "user", confirmed: true };
    await new ContactCollectionRepo(db).save(conv.id, state);
    await db.run("INSERT OR REPLACE INTO customer_facts(conversation_id, fact, learned_at) VALUES (?, ?, ?)", [conv.id, "Se llama Fernando", Date.now()]);
    const response = await adminApp.request("https://test/kb/test", { method: "POST", headers, body: new URLSearchParams({ query: "¿Qué servicios ofrecen?", conversation_id: conv.id }) }, env);
    expect(response.status).toBe(200);
    const system = JSON.stringify(vi.mocked(runLlmTurn).mock.calls.at(-1)![0].system);
    expect(system).toContain("Ana");
    expect(system).not.toContain("Se llama Fernando");
  });
  it("previews collection without storing contact data or invoking the LLM", async () => {
    const conv = await new ConversationsRepo(new Db(env.DB)).getOrCreate("zernio", "preview-only::account", "Fernando");
    const callsBefore = vi.mocked(runLlmTurn).mock.calls.length;
    const response = await adminApp.request("https://test/kb/test", { method: "POST", headers, body: new URLSearchParams({
      collection_preview: "1", conversation_id: conv.id,
      query: "Quiero contratar orientación vocacional para mi hija",
      collection_inputs: JSON.stringify(["Me llamo Ana", "por este WhatsApp", "sí"]),
    }) }, env);
    expect(response.status).toBe(200);
    const result: any = await response.json();
    expect(result).toMatchObject({ preview: true, writes: false });
    expect(result.steps[0].reply).toBe("¿Te registro como Fernando?");
    expect(result.steps.at(-1).state.mode).toBe("ready");
    expect((await new ContactCollectionRepo(new Db(env.DB)).get(conv.id)).mode).toBe("idle");
    expect(vi.mocked(runLlmTurn).mock.calls.length).toBe(callsBefore);
  });
  it("atomically saves identity, refreshes the panel, and leaves env untouched", async () => {
    const body = new URLSearchParams({ business_name: "Senses Psicólogos", bot_name: "SENSES", business_timezone: "America/Lima" });
    const response = await adminApp.request("https://test/config/identity", { method: "POST", headers, body }, env);
    expect(response.status).toBe(200);
    expect(await repo.get("business_name")).toBe("Senses Psicólogos");
    expect(await repo.get("business_timezone")).toBe("America/Lima");
    const page = await adminApp.request("https://test/config", { headers }, env);
    const html = await page.text();
    expect(html).toContain('value="America/Lima"'); expect(html).toContain("Senses Psicólogos");
    expect(html).not.toContain("Eraldo"); expect(env.BUSINESS_NAME).toBe("Test");
    body.set("business_name", "Must not save"); body.set("business_timezone", "Not/AZone");
    expect((await adminApp.request("https://test/config/identity", { method: "POST", headers, body }, env)).status).toBe(400);
    expect(await repo.get("business_name")).toBe("Senses Psicólogos");
    expect((await adminApp.request("https://test/config/identity", { method: "POST", headers: {}, body }, env)).status).toBe(401);
  });
  it("rolls back all identity fields on database failure", async () => {
    await repo.setMany({ business_name: "Existing", bot_name: "Before", business_timezone: "UTC" });
    await env.DB.exec("CREATE TRIGGER fail_llm_save BEFORE INSERT ON settings WHEN NEW.key = 'business_timezone' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    const response = await adminApp.request("https://test/config/identity", { method: "POST", headers, body: new URLSearchParams({ business_name: "After", bot_name: "After", business_timezone: "America/Lima" }) }, env);
    expect(response.status).toBe(500);
    expect(await repo.get("business_name")).toBe("Existing");
    expect(await repo.get("bot_name")).toBe("Before");
    expect(await repo.get("business_timezone")).toBe("UTC");
  });
  it("guards read-only knowledge diagnostics and excludes side-effect tools", async () => {
    const request = (auth: Record<string,string>) => adminApp.request("https://test/kb/test", { method: "POST", headers: auth, body: new URLSearchParams({ query: "alfombra" }) }, env);
    expect((await request({})).status).toBe(401);
    expect((await request({ ...headers, Origin: "https://another.example" })).status).toBe(403);
    const result = await request(headers);
    expect(result.status).toBe(200);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    const args = vi.mocked(runLlmTurn).mock.calls.at(-1)![0];
    expect(Object.keys(args.tools).sort()).toEqual(["catalogQuery", "searchKb"]);
    expect(JSON.stringify(args.system)).toContain("<knowledge_rules>");
  });
  it("returns the actual arithmetic response as JSON without querying knowledge", async () => {
    const response = await adminApp.request("https://test/config/llm-test", { headers: { ...headers, Accept: "application/json" } }, env);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, provider: "google", response: "2" });
    const args = vi.mocked(runLlmTurn).mock.calls.at(-1)![0];
    expect(args.messages[0].content).toContain("1 + 1");
    expect(args.tools).toEqual({});
    expect(args.maxOutputTokens).toBe(256);
  });
  it("confirms AJAX saves without redirecting and reports invalid fields inline", async () => {
    const auth = { ...headers, Accept: "application/json" };
    const saved = await post({ ...selection, llm_api_key_google: "new-key" }, auth);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ ok: true });
    expect(await repo.get("llm_provider")).toBe("google");
    const invalid = await post({ ...selection, llm_model: "" }, auth);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ ok: false });
  });
  it("rejects cross-site browser submissions before storing keys", async () => {
    const response = await post({ ...selection, llm_api_key_google: "must-not-save" }, { ...headers, Origin: "https://another-site.example" } as any);
    expect(response.status).toBe(403);
    expect(await repo.get("llm_api_key_google")).toBeNull();
  });
  it("requires authentication to store API keys", async () => {
    const response = await post({ ...selection, llm_api_key_google: "new-google" }, {} as any);
    expect(response.status).toBe(401);
    expect(await repo.get("llm_api_key_google")).toBeNull();
  });
  it("stores separate keys in D1 and never returns them in the page or response", async () => {
    const response = await post({ ...selection, llm_api_key_google: "sensitive-google-111", llm_api_key_xai: "sensitive-xai-222" });
    expect(response.status).toBe(302);
    expect(await response.text()).not.toContain("sensitive");
    expect(await repo.get("llm_api_key_google")).toBe("sensitive-google-111");
    expect(await repo.get("llm_api_key_xai")).toBe("sensitive-xai-222");
    const page = await adminApp.request("https://test/config?saved=1", { headers }, env);
    expect(page.status).toBe(200);
    expect(page.headers.get("Cache-Control")).toBe("no-store");
    const html = await page.text();
    expect(html).not.toContain("sensitive-google-111");
    expect(html).not.toContain("sensitive-xai-222");
    expect(html).toContain('type="password" value=""');
  });
  it("preserves saved keys when empty fields are submitted", async () => {
    await repo.setMany({ llm_api_key_google: "keep-google", llm_api_key_xai: "keep-xai" });
    expect((await post({ ...selection, llm_api_key_google: "", llm_api_key_xai: "" })).status).toBe(302);
    expect(await repo.get("llm_api_key_google")).toBe("keep-google");
    expect(await repo.get("llm_api_key_xai")).toBe("keep-xai");
  });
  it("rejects invalid configuration without persisting any submitted key", async () => {
    await repo.set("llm_api_key_google", "old-google");
    const response = await post({ ...selection, llm_model: "not a model", llm_api_key_google: "must-not-save-this" });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("must-not-save-this");
    expect(await repo.get("llm_api_key_google")).toBe("old-google");
  });
  it("rolls back the whole LLM batch if a D1 statement fails", async () => {
    await repo.set("llm_api_key_google", "old-google");
    await env.DB.exec("CREATE TRIGGER fail_llm_save BEFORE INSERT ON settings WHEN NEW.key = 'llm_model' BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    const response = await post({ ...selection, llm_api_key_google: "must-roll-back" });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("must-roll-back");
    expect(await repo.get("llm_api_key_google")).toBe("old-google");
    expect(await repo.get("llm_provider")).toBeNull();
  });
});
