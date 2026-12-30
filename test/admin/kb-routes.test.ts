/**
 * Tests for the Conocimiento (KB) tab routes.
 * Vectorize/AI stubbed; D1 real via miniflare.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { adminApp } from "../../src/admin/routes";
import { Db } from "../../src/db/client";
import { KbDocsRepo, MAX_DOC_CHARS } from "../../src/kb/docs";
import { SettingsRepo, SETTING_KEYS } from "../../src/db/settings";
import type { Env } from "../../src/env";

const PASSWORD = "secret123";

function basicAuthHeader(user: string, pass: string): string {
  const raw = `${user}:${pass}`;
  const b64 =
    typeof btoa === "function"
      ? btoa(raw)
      : Buffer.from(raw, "utf-8").toString("base64");
  return `Basic ${b64}`;
}

const AUTH = { Authorization: basicAuthHeader("admin", PASSWORD) };
const FORM = { ...AUTH, "Content-Type": "application/x-www-form-urlencoded" };

let env: Env;
let repo: KbDocsRepo;
let kbUpsert: ReturnType<typeof vi.fn>;
let kbDelete: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  const mf = await createTestMiniflare();
  const d1 = (await mf.getD1Database("DB")) as any;
  kbUpsert = vi.fn(async () => ({}));
  kbDelete = vi.fn(async () => ({}));
  env = {
    DB: d1,
    KB: { upsert: kbUpsert, deleteByIds: kbDelete },
    AI: {
      run: vi.fn(async (_m: string, input: { text: string[] }) => ({
        data: input.text.map(() => [0.1, 0.2]),
      })),
    },
    BOT_NAME: "TestBot",
    BUSINESS_NAME: "Negocio de Prueba",
    BOT_LANGUAGE: "es",
    BOT_TIER: "pro",
    BUFFER_SECONDS: "8",
    DASHBOARD_PASSWORD: PASSWORD,
  } as unknown as Env;
  repo = new KbDocsRepo(new Db(d1));
});

describe("KB tab", () => {
  it("guarda turnos y excepciones sin indexar ni sobrescribir el contexto",async()=>{
    const body=new URLSearchParams();
    for(const mode of ["general","presencial","virtual"])for(let i=0;i<7;i++)body.set(mode+i,"");
    body.set("general1","08:00-13:00, 14:00-20:00");
    body.set("date","2026-12-25");body.set("mode","general");body.set("hours","cerrado");
    const post=()=>adminApp.request("/kb/hours",{method:"POST",headers:FORM,body},env);
    const settings=new SettingsRepo(new Db(env.DB));
    await settings.set(SETTING_KEYS.businessContext,"Contexto existente");
    expect((await post()).status).toBe(303);
    const saved=await settings.get(SETTING_KEYS.hours);
    expect(JSON.parse(saved!).week.general[1]).toBe(body.get("general1"));
    expect(await settings.get(SETTING_KEYS.businessContext)).toBe("Contexto existente");
    expect(kbUpsert).not.toHaveBeenCalled();
    body.set("general1","13:00-08:00");
    expect((await post()).status).toBe(400);
    expect(await settings.get(SETTING_KEYS.hours)).toBe(saved);
    const html=await (await adminApp.request("/kb?hours_saved=1",{headers:AUTH},env)).text();
    expect(html).toContain("Horarios guardados");
    expect(html).toContain("2026-12-25");
  });
  it('saves context through HTMX with inline confirmation and no redirect',async()=>{
    const res=await adminApp.request('/kb/context',{method:'POST',headers:{...FORM,'HX-Request':'true'},body:new URLSearchParams({business_context:'Contexto sin recarga'})},env);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
    expect(await res.text()).toContain('Perfil del negocio guardado');
    expect(await new SettingsRepo(new Db(env.DB)).get(SETTING_KEYS.businessContext)).toBe('Contexto sin recarga');
    const html=await (await adminApp.request('/kb',{headers:AUTH},env)).text();
    expect(html).toContain('hx-target="#context-save-status"');
    expect(html).toContain('aria-live="polite"');
  });
  it("renders the list (empty state)", async () => {
    const res = await adminApp.request("/kb", { headers: AUTH }, env);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Conocimiento del bot");
    expect(html).toContain("Nuevo documento");
  });

  it("save persists the doc AND indexes it into Vectorize", async () => {
    const res = await adminApp.request(
      "/kb/save",
      {
        method: "POST",
        headers: FORM,
        body: new URLSearchParams({ title: "Horarios", content: "Abrimos 9-7 de lunes a sábado." }),
      },
      env,
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/admin/kb?saved=1");

    const docs = await repo.list();
    expect(docs).toHaveLength(1);
    expect(docs[0].title).toBe("Horarios");

    // Indexed on save: stale range deleted + fresh vector upserted.
    expect(kbDelete).toHaveBeenCalledTimes(1);
    expect(kbUpsert).toHaveBeenCalledTimes(1);
    const vectors = kbUpsert.mock.calls[0][0] as any[];
    expect(vectors[0].metadata.content).toContain("Abrimos 9-7");
  });

  it("saves essential context separately without indexing or replacing the manual prompt", async () => {
    const settings = new SettingsRepo(new Db(env.DB));
    await settings.set(SETTING_KEYS.systemPromptOverride, "Prompt manual existente");
    const res = await adminApp.request("/kb/context", {
      method: "POST", headers: FORM,
      body: new URLSearchParams({ business_context: "  Somos Senses.  " }),
    }, env);
    expect(res.status).toBe(302);
    expect(await settings.get(SETTING_KEYS.businessContext)).toBe("Somos Senses.");
    expect(await settings.get(SETTING_KEYS.systemPromptOverride)).toBe("Prompt manual existente");
    expect(kbUpsert).not.toHaveBeenCalled();
    const html = await (await adminApp.request("/kb", { headers: AUTH }, env)).text();
    expect(html).toContain("Perfil del negocio");
    expect(html).toContain("Somos Senses.");
    expect(html).toContain("Tienes un prompt manual activo");
  });

  it("rejects oversized edits without truncating or modifying the saved document", async () => {
    await repo.upsert({ id: "existing", title: "Original", content: "Conservar" });
    const res = await adminApp.request("/kb/save", {
      method: "POST", headers: FORM,
      body: new URLSearchParams({ id: "existing", title: "Cambio", content: "x".repeat(MAX_DOC_CHARS + 1) }),
    }, env);
    expect(res.status).toBe(400);
    expect((await repo.getById("existing"))?.content).toBe("Conservar");
    expect(kbUpsert).not.toHaveBeenCalled();
    expect(kbDelete).not.toHaveBeenCalled();
  });

  it("editing keeps the same id (hidden field) and re-indexes", async () => {
    await adminApp.request(
      "/kb/save",
      { method: "POST", headers: FORM, body: new URLSearchParams({ title: "T", content: "v1" }) },
      env,
    );
    const [doc] = await repo.list();

    await adminApp.request(
      "/kb/save",
      { method: "POST", headers: FORM, body: new URLSearchParams({ id: doc.id, title: "T", content: "v2" }) },
      env,
    );
    const docs = await repo.list();
    expect(docs).toHaveLength(1);
    expect(docs[0].content).toBe("v2");
    expect(kbUpsert).toHaveBeenCalledTimes(2);
  });

  it("rejects an empty save without touching the index", async () => {
    const res = await adminApp.request(
      "/kb/save",
      { method: "POST", headers: FORM, body: new URLSearchParams({ title: "", content: "" }) },
      env,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Completa el título y el contenido");
    expect(await repo.list()).toHaveLength(0);
    expect(kbUpsert).not.toHaveBeenCalled();
  });

  it("delete removes the doc and its vectors", async () => {
    await adminApp.request(
      "/kb/save",
      { method: "POST", headers: FORM, body: new URLSearchParams({ title: "T", content: "C" }) },
      env,
    );
    const [doc] = await repo.list();
    kbDelete.mockClear();

    const res = await adminApp.request(
      `/kb/${encodeURIComponent(doc.id)}/delete`,
      { method: "POST", headers: AUTH },
      env,
    );
    expect(res.status).toBe(302);
    expect(await repo.list()).toHaveLength(0);
    expect(kbDelete).toHaveBeenCalledTimes(1);
    expect((kbDelete.mock.calls[0][0] as string[])[0]).toBe(`dash:${doc.id}#0`);
  });

  it("requires auth", async () => {
    const res = await adminApp.request("/kb", {}, env);
    expect(res.status).toBe(401);
  });
});
