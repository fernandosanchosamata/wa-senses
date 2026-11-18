import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createTestMiniflare } from "../helpers/miniflareSetup";
import { Db } from "../../src/db/client";
import { ConversationsRepo } from "../../src/db/conversations";
import { LeadsRepo } from "../../src/db/leads";
import { ContactCollectionRepo } from "../../src/contacts/repo";
import { prepareContactTurn, saveConfirmedContact } from "../../src/contacts/turn";
import { advanceCollection, emptyCollection } from "../../src/contacts/collection";
import { captureLeadTool } from "../../src/tools/captureLead";
let mf: Awaited<ReturnType<typeof createTestMiniflare>>, env: any, db: Db, id: string;
beforeAll(async () => { mf = await createTestMiniflare(); env = { DB: await mf.getD1Database("DB") }; db = new Db(env.DB); });
afterAll(async () => mf?.dispose());
beforeEach(async () => {
  await env.DB.exec("DROP TRIGGER IF EXISTS fail_contact_lead");
  await env.DB.exec("DELETE FROM leads; DELETE FROM conversations;");
  id = (await new ConversationsRepo(db).getOrCreate("zernio", "opaque::account", "Fernando")).id;
});

it("persists a prefixed name confirmation and does not ask again on the next turn", async () => {
  await prepareContactTurn(env, id, "Quiero contratar orientación vocacional para mi hija", "zernio", "opaque::account");
  const confirmation = await prepareContactTurn(env, id, "Sí, soy Fernando", "zernio", "opaque::account");
  expect(confirmation.state.pending).toBe("contact");
  const saved = await new ContactCollectionRepo(db).get(id);
  expect(saved.fields.name).toEqual({ value: "Fernando", source: "user", confirmed: true });
  const contact = await prepareContactTurn(env, id, "Por este WhatsApp", "zernio", "opaque::account");
  expect(contact.state.pending).toBe("consent");
  expect(contact.state.consent).not.toBe(true);
});

it("retries a failed lead write with the same persisted identifier", async () => {
  let state = advanceCollection(emptyCollection(), "Quiero contratar orientación vocacional para mí. Me llamo Ana, mi correo es ana@example.com", "zernio").state;
  state = advanceCollection(state, "sí", "zernio").state;
  await env.DB.exec("CREATE TRIGGER fail_contact_lead BEFORE INSERT ON leads BEGIN SELECT RAISE(ABORT, 'test failure'); END");
  await expect(saveConfirmedContact(env, id, "opaque::account", state)).rejects.toThrow();
  const persisted = await new ContactCollectionRepo(db).get(id);
  expect(persisted.leadId).toBeTruthy();
  await env.DB.exec("DROP TRIGGER fail_contact_lead");
  expect(await saveConfirmedContact(env, id, "opaque::account", persisted)).toBe(persisted.leadId);
  expect(await new LeadsRepo(db).list(10)).toHaveLength(1);
});

it("persists across repo instances, preserves other metadata and isolates customers", async () => {
  await db.run("UPDATE conversations SET metadata = ? WHERE id = ?", ['{"unrelated":"keep"}', id]);
  const turn = await prepareContactTurn(env, id, "Quiero contratar orientación vocacional", "zernio", "opaque::account");
  expect(turn.state.fields.name).toMatchObject({ value: "Fernando", source: "profile", confirmed: false });
  expect((await new ContactCollectionRepo(db).get(id)).pending).toBe("recipient");
  expect(JSON.parse((await new ConversationsRepo(db).getById(id))!.metadata!).unrelated).toBe("keep");
  const other = (await new ConversationsRepo(db).getOrCreate("zernio", "other::account")).id;
  expect((await new ContactCollectionRepo(db).get(other)).fields).toEqual({});
});

it("uses confirmed values and one stable lead on repeated captures, never treats opaque ID as phone", async () => {
  let state = advanceCollection(emptyCollection(), "Quiero contratar orientación vocacional para mi hija. Me llamo Ana, mi correo es ana@example.com", "zernio").state;
  state = advanceCollection(state, "sí", "zernio").state;
  state.managed = true;
  const first = await saveConfirmedContact(env, id, "opaque::account", state);
  expect(await saveConfirmedContact(env, id, "opaque::account", state)).toBe(first);
  const tool = captureLeadTool(env, () => id);
  const result = await tool.execute!({ name: "Wrong name", contact: "wrong@example.com", intent: "Wrong service" }, {} as any);
  expect(result).toMatchObject({ leadId: first });
  const leads = await new LeadsRepo(db).list(10);
  expect(leads).toHaveLength(1);
  expect(leads[0]).toMatchObject({ name: "Ana", contact: "ana@example.com", channel_user_id: "opaque::account", intent: "Orientación vocacional" });
});

it("blocks capture until confirmation and can preview without altering production-like state", async () => {
  const preview = await prepareContactTurn(env, id, "Quiero contratar orientación vocacional", "zernio", "opaque::account", false);
  expect(preview.reply).toContain("para ti");
  expect((await new ContactCollectionRepo(db).get(id)).mode).toBe("idle");
  await prepareContactTurn(env, id, "Quiero contratar orientación vocacional", "zernio", "opaque::account");
  expect(await captureLeadTool(env, () => id).execute!({ intent: "interés" }, {} as any)).toMatchObject({ error: "contact_details_pending" });
  expect(await new LeadsRepo(db).list(10)).toHaveLength(0);
});

it("does not re-observe a name after refusal to share data", async () => {
  await prepareContactTurn(env, id, "Quiero contratar orientación vocacional", "zernio", "opaque::account");
  await prepareContactTurn(env, id, "No quiero compartir mis datos", "zernio", "opaque::account");
  const result = await prepareContactTurn(env, id, "hola", "zernio", "opaque::account");
  expect(result.state.fields.name).toBeUndefined();
  expect(result.state.mode).toBe("declined");
});
