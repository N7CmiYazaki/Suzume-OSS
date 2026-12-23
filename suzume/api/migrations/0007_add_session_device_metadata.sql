ALTER TABLE sessions
    ADD COLUMN device_name TEXT NOT NULL DEFAULT '不明な端末',
    ADD COLUMN last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE sessions SET last_seen_at = created_at;

CREATE INDEX IF NOT EXISTS sessions_active_user_idx
    ON sessions (user_id, expires_at)
    WHERE revoked_at IS NULL;
