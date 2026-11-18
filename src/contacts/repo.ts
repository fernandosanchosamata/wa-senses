import { Db } from "../db/client";
import { emptyCollection, type ContactCollection } from "./collection";

/** Private D1 metadata, not Agent.setState (which broadcasts state to clients). */
export class ContactCollectionRepo {
  constructor(private readonly db: Db) {}
  async get(conversationId: string): Promise<ContactCollection> {
    const row = await this.db.first<{ metadata: string | null }>("SELECT metadata FROM conversations WHERE id = ?", [conversationId]);
    try {
      const value = JSON.parse(row?.metadata || "{}").contactCollection;
      return value?.version === 1 && value.fields && typeof value.fields === "object" ? value : emptyCollection();
    } catch { return emptyCollection(); }
  }
  async save(conversationId: string, state: ContactCollection): Promise<void> {
    await this.db.run("UPDATE conversations SET metadata = json_set(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END, '$.contactCollection', json(?)) WHERE id = ?", [JSON.stringify(state), conversationId]);
  }
}
