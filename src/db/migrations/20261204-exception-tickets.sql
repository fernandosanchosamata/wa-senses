-- Routine commercial work belongs to the pipeline. Preserve closed ticket history.
UPDATE tickets SET status='resolved',resolved_at=CAST(strftime('%s','now') AS INTEGER)*1000,
 resolved_by='system:pipeline'
WHERE status!='resolved' AND (id LIKE 'receipt:%' OR id LIKE 'paid:%' OR id LIKE 'commercial:%');

-- Keep the oldest open exception and copy the context of its duplicates before closing them.
UPDATE tickets AS keeper SET category=CASE WHEN EXISTS(SELECT 1 FROM tickets urgent WHERE urgent.conversation_id=keeper.conversation_id AND urgent.status!='resolved' AND urgent.category='safety') THEN 'safety' ELSE keeper.category END,
 summary=keeper.summary || char(10) ||
 (SELECT group_concat('Caso consolidado [' || duplicate.id || ']: ' || duplicate.summary,char(10))
  FROM tickets duplicate WHERE duplicate.conversation_id=keeper.conversation_id AND duplicate.status!='resolved' AND duplicate.id!=keeper.id)
WHERE keeper.status!='resolved' AND keeper.conversation_id IS NOT NULL
 AND keeper.id=(SELECT first.id FROM tickets first WHERE first.conversation_id=keeper.conversation_id AND first.status!='resolved' ORDER BY first.created_at,first.id LIMIT 1)
 AND EXISTS(SELECT 1 FROM tickets duplicate WHERE duplicate.conversation_id=keeper.conversation_id AND duplicate.status!='resolved' AND duplicate.id!=keeper.id);

UPDATE tickets AS duplicate SET status='resolved',resolved_at=CAST(strftime('%s','now') AS INTEGER)*1000,
 resolved_by='system:merged:' || (SELECT keeper.id FROM tickets keeper WHERE keeper.conversation_id=duplicate.conversation_id AND keeper.status!='resolved' ORDER BY keeper.created_at,keeper.id LIMIT 1)
WHERE duplicate.status!='resolved' AND duplicate.conversation_id IS NOT NULL
 AND duplicate.id!=(SELECT keeper.id FROM tickets keeper WHERE keeper.conversation_id=duplicate.conversation_id AND keeper.status!='resolved' ORDER BY keeper.created_at,keeper.id LIMIT 1);

UPDATE conversations SET open_ticket_id=(SELECT id FROM tickets WHERE conversation_id=conversations.id AND status!='resolved' LIMIT 1);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tickets_one_active_conversation ON tickets(conversation_id)
 WHERE conversation_id IS NOT NULL AND status!='resolved';

CREATE TABLE IF NOT EXISTS conversation_analysis_locks (
 conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
 token TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
