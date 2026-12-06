import { Db } from "./client";
import { adviceFromMetadata,adviceSummary } from "../commerce/advice";

export interface Lead {
  id: string;
  conversation_id: string | null;
  name: string | null;
  contact: string | null;
  channel_user_id: string | null;
  intent: string;
  notes: string | null;
  status: "new" | "contacted" | "sold" | "lost";
  exported_to: string | null;
  external_id: string | null;
  /** JSON con los campos propios del nicho (o null). Ver leadMetadata(). */
  metadata: string | null;
  created_at: number;
  updated_at: number;
}

export interface CreateLeadInput {
  conversationId: string | null;
  channelUserId: string | null;
  name?: string;
  contact?: string;
  intent: string;
  notes?: string;
  /** Campos propios del nicho; se serializan a JSON en la columna metadata. */
  metadata?: Record<string, string | number | null>;
}

/** Parsea el JSON de metadata de un lead a un objeto plano (vacío si no hay/está roto). */
export function leadMetadata(lead: Pick<Lead, "metadata">): Record<string, string> {
  if (!lead.metadata) return {};
  try {
    const o = JSON.parse(lead.metadata);
    if (!o || typeof o !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v !== null && v !== undefined) out[k] = String(v);
    }
    return out;
  } catch {
    return {};
  }
}

export class LeadsRepo {
  constructor(private readonly db: Db) {}

  /** Stable collection ID prevents duplicate rows on a retried save. */
  async saveCollected(id: string, input: CreateLeadInput): Promise<string> {
    const now = Date.now();
    await this.db.run(`INSERT INTO leads (id, conversation_id, name, contact, channel_user_id, intent, notes, metadata, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, contact=excluded.contact, intent=excluded.intent,
        metadata=json_patch(COALESCE(leads.metadata, '{}'), excluded.metadata), updated_at=excluded.updated_at
      WHERE leads.conversation_id=excluded.conversation_id`,
      [id, input.conversationId, input.name ?? null, input.contact ?? null, input.channelUserId, input.intent, input.notes ?? null, JSON.stringify(input.metadata || {}), now, now]);
    return id;
  }

  async create(input: CreateLeadInput): Promise<string> {
    const id = crypto.randomUUID();
    const now = Date.now();
    const metadata =
      input.metadata && Object.keys(input.metadata).length > 0
        ? JSON.stringify(input.metadata)
        : null;
    await this.db.run(
      `INSERT INTO leads (id, conversation_id, name, contact, channel_user_id, intent, notes, metadata, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.conversationId,
        input.name ?? null,
        input.contact ?? null,
        input.channelUserId,
        input.intent,
        input.notes ?? null,
        metadata,
        now,
        now,
      ],
    );
    return id;
  }

  async list(limit: number, status?: string): Promise<Lead[]> {
    const rows=await this.db.all<Lead & {commercial_summary:string|null;conversation_metadata:string|null;analysis_summary:string|null;analyzed_at:number|null;last_message_at:number|null}>(`
      SELECT l.*,c.metadata AS conversation_metadata,i.summary AS analysis_summary,i.analyzed_at,c.last_message_at,CASE WHEN q.id IS NULL THEN NULL
       WHEN p.status='verified' AND co.status='appointment_confirmed' THEN 'Cita confirmada · adelanto verificado'
       WHEN p.status='verified' THEN 'Adelanto verificado · pendiente de confirmar cita'
       WHEN EXISTS(SELECT 1 FROM payment_receipts r WHERE r.payment_id=p.id) THEN 'Comprobante recibido · pago pendiente de verificación'
       ELSE 'Propuesta aceptada · pendiente de recibir comprobante' END AS commercial_summary
      FROM leads l LEFT JOIN conversations c ON c.id=l.conversation_id LEFT JOIN commercial_quotes q ON l.id='quote:'||q.id
      LEFT JOIN commercial_payments p ON p.quote_id=q.id
      LEFT JOIN commercial_coordination co ON co.payment_id=p.id
      LEFT JOIN conversation_insights i ON i.conversation_id=l.conversation_id
      ${status?'WHERE l.status=?':''} ORDER BY l.created_at DESC LIMIT ?`,status?[status,limit]:[limit]);
    return rows.map(({commercial_summary,conversation_metadata,analysis_summary,analyzed_at,last_message_at,...lead})=>({...lead,
      contact:lead.contact&&((lead.contact===lead.channel_user_id&&!/^\+?\d{9,15}$/.test(lead.contact))||lead.contact.includes('::')||/^[a-f\d]{20,}$/i.test(lead.contact))?null:lead.contact,
      // Reuse the saved analysis; live financial records always remain authoritative.
      // Keep its date and freshness explicit so a historical payment claim cannot replace today's status.
      intent:[
        commercial_summary?`Estado comercial actual: ${commercial_summary}`:lead.intent,
        lead.conversation_id?adviceSummary(adviceFromMetadata(conversation_metadata)):null,
        analysis_summary?.trim()&&analyzed_at
          ?`Análisis de conversación (${new Date(analyzed_at).toISOString().slice(0,16).replace('T',' ')} UTC${last_message_at&&last_message_at>analyzed_at?'; hay mensajes posteriores pendientes de analizar':''}): ${analysis_summary.trim()}`
          :null,
      ].filter(Boolean).join("\n\n"),
    }));
  }

  async setStatus(id: string, status: Lead["status"]): Promise<void> {
    await this.db.run(
      "UPDATE leads SET status = ?, updated_at = ? WHERE id = ?",
      [status, Date.now(), id],
    );
  }

  async setExported(id: string, target: string, externalId: string): Promise<void> {
    await this.db.run(
      "UPDATE leads SET exported_to = ?, external_id = ?, updated_at = ? WHERE id = ?",
      [target, externalId, Date.now(), id],
    );
  }
}
