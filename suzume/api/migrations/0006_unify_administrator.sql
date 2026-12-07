ALTER TABLE users ADD COLUMN permissions TEXT[] NOT NULL DEFAULT '{}';

UPDATE users
SET role = 'administrator',
    permissions = CASE WHEN role = 'super_admin' THEN ARRAY['manage_users'] ELSE '{}' END,
    updated_at = NOW()
WHERE role IN ('admin', 'super_admin');

ALTER TABLE users ADD CONSTRAINT users_administrator_permissions
CHECK (role = 'administrator' OR cardinality(permissions) = 0);
