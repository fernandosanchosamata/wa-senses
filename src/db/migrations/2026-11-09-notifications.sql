CREATE TABLE IF NOT EXISTS notification_events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  conversation_id TEXT,
  ticket_id TEXT,
  lead_id TEXT,
  pause_applied_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE SET NULL,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE SET NULL,
  FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS notification_jobs (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  provider_id TEXT,
  error TEXT,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (event_id) REFERENCES notification_events(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_notification_jobs_status ON notification_jobs(status,updated_at);
