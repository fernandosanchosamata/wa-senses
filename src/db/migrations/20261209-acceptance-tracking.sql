-- Fase 4: presentación estructurada de cotizaciones y trazabilidad de bloqueos.
-- Aplicar una sola vez sobre una base existente:
--   pnpm exec wrangler d1 execute senses_bot_db --file=src/db/migrations/20261209-acceptance-tracking.sql --remote
ALTER TABLE commercial_quotes ADD COLUMN presented_message_id TEXT;
ALTER TABLE commercial_quotes ADD COLUMN presented_at INTEGER;
CREATE TABLE IF NOT EXISTS commercial_events (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  quote_id TEXT,
  type TEXT NOT NULL,
  reason TEXT,
  previous_status TEXT,
  next_status TEXT,
  actor TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_commercial_events_conversation ON commercial_events(conversation_id, created_at);
