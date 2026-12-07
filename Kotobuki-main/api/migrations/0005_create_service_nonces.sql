CREATE TABLE IF NOT EXISTS service_nonces (
    nonce TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS service_nonces_expires_at_idx
    ON service_nonces (expires_at);
