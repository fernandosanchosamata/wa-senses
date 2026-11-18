import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminApp } from "../../src/admin/routes";
import { layout } from "../../src/admin/views/layout";
import type { Env } from "../../src/env";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { Hono } from "hono";

let mf: Awaited<ReturnType<typeof createTestMiniflare>>;
let env: Env;
const headers = { Authorization: `Basic ${Buffer.from("admin:test-password").toString("base64")}` };
const app = new Hono<{ Bindings: Env }>().route("/admin", adminApp);
beforeAll(async () => {
  mf = await createTestMiniflare();
  env = { DB: await mf.getD1Database("DB"), DASHBOARD_PASSWORD: "test-password" } as unknown as Env;
});
afterAll(async () => { await mf?.dispose(); });

describe.each(["free", "pro"] as const)("removed admin pages (%s)", tier => {
  it("omits campaigns and the analysis section from navigation", () => {
    const html = layout({ title: "Test", activeTab: "overview", body: "", env: { ...env, BOT_TIER: tier } });
    expect(html).not.toContain("Análisis");
    for (const path of ["campanas", "insights", "stats", "costs"]) expect(html).not.toContain(`/admin/${path}`);
    expect(html).toContain("/admin/conversations");
    expect(html).toContain(tier === "pro" ? "/admin/mejoras" : "/admin/upgrade");
  });
  it.each([
    ["GET", "/campanas"], ["POST", "/campanas/send"],
    ["GET", "/insights"], ["POST", "/insights/analyze"],
    ["GET", "/stats"], ["GET", "/costs"], ["POST", "/costs/budget"],
  ])("returns 404 for %s %s", async (method, path) => {
    const res = await app.request(`https://example.com/admin${path}`, { method, headers }, { ...env, BOT_TIER: tier });
    expect(res.status).toBe(404);
  });
});
