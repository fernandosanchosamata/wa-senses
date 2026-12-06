import { Db } from "../db/client";
export interface NoticeEvent { id: string; kind: "commercial" | "support" | "health" | "test" | "window"; conversation_id: string | null; ticket_id: string | null; lead_id: string | null; pause_applied_at: number | null; created_at: number }
export interface NoticeJob { id: string; event_id: string; channel: "email" | "telegram" | "whatsapp" | "unconfigured"; payload: string; status: "pending" | "sending" | "sent" | "failed" | "unknown" | "not_configured" | "skipped"; attempts: number; provider_id: string | null; error: string | null; updated_at: number }
export class NoticeStore {
  constructor(public readonly db: Db) {}
  async enqueue(event: NoticeEvent, jobs: {channel: NoticeJob["channel"]; payload: unknown}[]) {
    const statements = [this.db.d1.prepare("INSERT OR IGNORE INTO notification_events(id,kind,conversation_id,ticket_id,lead_id,created_at) VALUES (?,?,?,?,?,?)").bind(event.id,event.kind,event.conversation_id,event.ticket_id,event.lead_id,event.created_at)];
    for (const job of jobs.length ? jobs : [{channel: "unconfigured" as const, payload: {}}]) statements.push(this.db.d1.prepare("INSERT OR IGNORE INTO notification_jobs(id,event_id,channel,payload,status,attempts,updated_at) VALUES (?,?,?,?,?,0,?)").bind(`${event.id}:${job.channel}`,event.id,job.channel,JSON.stringify(job.payload),job.channel === "unconfigured" ? "not_configured":"pending",Date.now()));
    await this.db.d1.batch(statements);
  }
  jobs(eventId: string) { return this.db.all<NoticeJob>("SELECT * FROM notification_jobs WHERE event_id = ?", [eventId]); }
  async claim(id: string) {
    const result = await this.db.run("UPDATE notification_jobs SET status='sending',attempts=attempts+1,updated_at=? WHERE id=? AND status='pending'", [Date.now(),id]);
    return result.meta?.changes === 1;
  }
  async finish(id: string, status: NoticeJob["status"], providerId: string | null, error: string | null) {
    await this.db.run("UPDATE notification_jobs SET status=?,provider_id=?,error=?,updated_at=? WHERE id=?",[status,providerId,error,Date.now(),id]);
  }
}
