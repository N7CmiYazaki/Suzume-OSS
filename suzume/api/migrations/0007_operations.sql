CREATE TABLE custom_roles (
  name text PRIMARY KEY,
  grants text[] NOT NULL
);
ALTER TABLE users ADD custom_role text REFERENCES custom_roles(name),
  ADD CONSTRAINT custom_base CHECK (custom_role IS NULL OR role='viewer');
ALTER TABLE audit_logs ADD target text, ADD before_state jsonb, ADD after_state jsonb;
CREATE INDEX login_history ON audit_logs(user_id,created_at DESC)
  WHERE result='success' AND action IN ('2fa_confirm','2fa_verify');
CREATE INDEX audit_page ON audit_logs(created_at DESC,id DESC);
CREATE TABLE audit_policy (singleton boolean PRIMARY KEY CHECK(singleton), days int CHECK(days BETWEEN 1 AND 3650));
INSERT INTO audit_policy VALUES(true,NULL);
CREATE TABLE invitations (
  id uuid PRIMARY KEY, email text NOT NULL UNIQUE, role text NOT NULL,
  digest text NOT NULL UNIQUE, expires_at timestamptz NOT NULL
);
CREATE VIEW directory AS
SELECT u.id,email,coalesce(custom_role,role) AS role, permissions,is_active,totp_enabled,created_at,
  CASE WHEN role='administrator' AND 'manage_users'=ANY(permissions)
       THEN ARRAY['manage_users','users.read','users.create','users.update','users.delete','audit.read']
       WHEN role='administrator' THEN ARRAY['users.read']
       ELSE coalesce(r.grants,'{}') END AS effective,
  (SELECT max(created_at) FROM audit_logs WHERE user_id=u.id AND result='success'
    AND action IN ('2fa_confirm','2fa_verify')) AS last_login,
  (SELECT count(*) FROM sessions WHERE user_id=u.id AND revoked_at IS NULL AND expires_at>now()) AS sessions
FROM users u LEFT JOIN custom_roles r ON u.custom_role=r.name;
