-- Dedicated console D1.
CREATE TABLE IF NOT EXISTS roles(name TEXT PRIMARY KEY, grants TEXT NOT NULL);
INSERT OR IGNORE INTO roles VALUES ('administrator','["users.read"]'),('viewer','[]'),('editor','[]');
CREATE TABLE IF NOT EXISTS users(
 id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
 role TEXT NOT NULL REFERENCES roles(name), manager INTEGER NOT NULL DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, totp TEXT, revision INTEGER DEFAULT 0,
 created_at TEXT NOT NULL, last_login TEXT,
 CHECK(manager=0 OR role='administrator')
);
CREATE TABLE IF NOT EXISTS challenges(
 digest TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), revision INTEGER NOT NULL,
 pending TEXT, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
 digest TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES users(id), revision INTEGER NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(uid,expires);
CREATE TABLE IF NOT EXISTS attempts(bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,role TEXT NOT NULL CHECK(role IN ('viewer','editor')),digest TEXT NOT NULL UNIQUE,expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(
 id TEXT PRIMARY KEY, user_id TEXT, action TEXT, result TEXT, target TEXT,
 before_state TEXT, after_state TEXT, request_id TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS by_date ON audit(created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS by_user ON audit(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS policy(id INTEGER PRIMARY KEY CHECK(id=1),days INTEGER CHECK(days BETWEEN 0 AND 3650));
INSERT OR IGNORE INTO policy VALUES (1,0);
