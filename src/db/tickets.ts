import { Db } from "./client";

export interface Ticket {
  id: string;
  conversation_id: string | null;
  category: string;
  summary: string;
  transcript: string;
  status: "open" | "in_progress" | "resolved";
  resolved_at: number | null;
  resolved_by: string | null;
  created_at: number;
}

export interface CreateTicketInput {
  conversationId: string | null;
  category: string;
  summary: string;
  transcript: string;
}

export class TicketsRepo {
  constructor(private readonly db: Db) {}

  async create(input: CreateTicketInput): Promise<string> {
    const id = crypto.randomUUID();
    await this.db.run(
      `INSERT INTO tickets (id, conversation_id, category, summary, transcript, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(conversation_id) WHERE conversation_id IS NOT NULL AND status != 'resolved'
       DO UPDATE SET category=CASE WHEN tickets.category='safety' OR excluded.category='safety' THEN 'safety' ELSE tickets.category END,
         summary=CASE WHEN instr(tickets.summary,excluded.summary)>0 THEN tickets.summary
         ELSE substr(tickets.summary || char(10) || excluded.summary,1,20000) END,
         transcript=CASE WHEN excluded.transcript='' OR instr(tickets.transcript,excluded.transcript)>0 THEN tickets.transcript
         ELSE substr(tickets.transcript || char(10) || excluded.transcript,1,40000) END`,
      [id, input.conversationId, input.category, input.summary, input.transcript, Date.now()],
    );
    const active=input.conversationId?await this.db.first<{id:string}>("SELECT id FROM tickets WHERE conversation_id=? AND status!='resolved'",[input.conversationId]):null;
    const ticketId=active?.id??id;
    if(input.conversationId)await this.db.run('UPDATE conversations SET open_ticket_id=? WHERE id=?',[ticketId,input.conversationId]);
    return ticketId;
  }

  async getById(id: string): Promise<Ticket | null> {
    return this.db.first<Ticket>("SELECT * FROM tickets WHERE id = ?", [id]);
  }

  async listOpen(): Promise<Ticket[]> {
    return this.db.all<Ticket>(
      "SELECT * FROM tickets WHERE status != 'resolved' ORDER BY created_at DESC",
    );
  }

  async resolve(id: string, resolvedBy: string): Promise<void> {
    await this.db.run(
      "UPDATE tickets SET status = 'resolved', resolved_at = ?, resolved_by = ? WHERE id = ? AND status!='resolved'",
      [Date.now(), resolvedBy, id],
    );
    await this.db.run('UPDATE conversations SET open_ticket_id=NULL WHERE open_ticket_id=?',[id]);
  }
}
