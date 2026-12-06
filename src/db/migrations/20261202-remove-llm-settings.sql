-- Model configuration belongs to deployment variables; credentials belong to Worker secrets.
-- Deliberately deletes existing values without migrating any credentials.
DELETE FROM settings WHERE substr(key, 1, 4) = 'llm_';
