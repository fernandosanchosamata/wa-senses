import type { Env } from "../env";
import { Db } from "../db/client";
import { ConversationsRepo } from "../db/conversations";
import { CustomerFactsRepo } from "../db/facts";
import { LeadsRepo } from "../db/leads";
import { ContactCollectionRepo } from "./repo";
import { advanceCollection, observeName, emptyCollection, type ContactCollection } from "./collection";

export async function prepareContactTurn(env: Env, conversationId: string, text: string, channel: string, channelUserId: string, persist = true) {
  const db = new Db(env.DB), repo = new ContactCollectionRepo(db);
  let previous = await repo.get(conversationId);
  if (previous.leadId) {
    const lead = await db.first<{status:string}>("SELECT status FROM leads WHERE id=? AND conversation_id=?",[previous.leadId,conversationId]);
    if (!lead || ["sold","lost"].includes(lead.status)) {
      const old = previous.fields;
      previous = emptyCollection();
      for (const field of ["name","contact"] as const) if (old[field]) previous.fields[field] = { ...old[field]!, source:"lead", confirmed:false };
    }
  }
  previous.managed = true;
  const canObserve = previous.mode !== "declined" && previous.mode !== "idle" || /interes|contrat|reserv|agend|coordinar/i.test(text);
  if (!previous.leadId && canObserve) {
    const lead = await db.first<{ id: string; name: string | null; contact: string | null }>("SELECT id, name, contact FROM leads WHERE conversation_id = ? AND status IN ('new','contacted') ORDER BY updated_at DESC LIMIT 1", [conversationId]);
    if (lead) {
      previous.leadId = lead.id;
      previous = observeName(previous, lead.name ?? undefined, "lead");
      if (!previous.fields.contact && lead.contact) previous.fields.contact = { value: lead.contact.slice(0,150), source: "lead", confirmed: false };
    }
  }
  if (!previous.fields.name && canObserve) {
    const conversation = await new ConversationsRepo(db).getById(conversationId);
    try {
      const facts = await new CustomerFactsRepo(db).forConversation(conversationId, 8);
      previous = observeName(previous, facts.map(f => f.fact.match(/^Se llama (.+)$/i)?.[1]).find(Boolean), "memory");
    } catch { /* Profile is an observation, not confirmed identity. */ }
    previous = observeName(previous, conversation?.display_name ?? undefined, "profile");
  }
  const decision = advanceCollection(previous, text, channel);
  if (persist) {
    try { await repo.save(conversationId, decision.state); }
    catch { throw Object.assign(new Error("Contact collection storage failed"), { collectionActive: decision.state.mode !== "idle" }); }
  }
  return { ...decision, conversationId, channelUserId };
}

export async function saveConfirmedContact(env: Env, conversationId: string, channelUserId: string, state: ContactCollection) {
  if (state.mode !== "ready" || !state.consent) throw new Error("Contact collection is not confirmed");
  if (!["service", "recipient", "name", "contact"].every(field => state.fields[field as keyof typeof state.fields]?.confirmed)) throw new Error("Contact fields are incomplete");
  if (state.fields.recipient?.value === "institución" && !state.fields.institution?.confirmed) throw new Error("Institution is not confirmed");
  if (!state.leadId) state.leadId = crypto.randomUUID();
  const repo = new ContactCollectionRepo(new Db(env.DB));
  await repo.save(conversationId, state);
  const f = state.fields;
  const channelContact = channelUserId || (await new ConversationsRepo(new Db(env.DB)).getById(conversationId))?.channel_user_id || null;
  await new LeadsRepo(new Db(env.DB)).saveCollected(state.leadId, {
    conversationId, channelUserId: channelContact, name: f.name?.value, contact: f.contact?.value,
    intent: f.service?.value || "Solicitud de contacto",
    metadata: { recipient: f.recipient?.value || "", institution: f.institution?.value || "", collection_confirmed: "true" },
  });
  state.leadSaved = true;
  await repo.save(conversationId, state);
  return state.leadId;
}
