CREATE TABLE IF NOT EXISTS commercial_pipeline_interests (
  conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
  evidence TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS commercial_receipt_reviews (
  receipt_id TEXT PRIMARY KEY REFERENCES payment_receipts(id) ON DELETE CASCADE,
  actor TEXT NOT NULL,
  started_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pipeline_interests_created ON commercial_pipeline_interests(created_at);
INSERT OR IGNORE INTO commercial_pipeline_interests(conversation_id,message_id,evidence,created_at)
SELECT conversation_id,id,substr(content,1,1000),created_at FROM messages
WHERE role='user' AND (
 lower(content) LIKE '%necesito%' OR lower(content) LIKE '%necesitamos%'
 OR lower(content) LIKE '%para mi%' OR lower(content) LIKE '%para mí%'
 OR lower(content) LIKE '%para mi hijo%' OR lower(content) LIKE '%para mi hija%'
 OR lower(content) LIKE '%busco%terapia%' OR lower(content) LIKE '%busco%psic%'
 OR lower(content) LIKE '%quiero%consulta%' OR lower(content) LIKE '%quiero%evaluaci%'
) AND lower(content) NOT LIKE '%no necesito%' AND lower(content) NOT LIKE '%no quiero%'
ORDER BY created_at ASC;
