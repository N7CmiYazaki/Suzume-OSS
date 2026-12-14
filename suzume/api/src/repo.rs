//! データアクセス (仕様書 §9 / repositories)
//! 本番=Heroku Postgres (SQLx)、テスト=インメモリ実装。
use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Duration, Utc};
use sqlx::PgPool;
use tokio::sync::Mutex;
use uuid::Uuid;

use crate::errors::ApiError;
use crate::models::{
    AuditRecord, Challenge, Permission, RecoveryCodeRecord, Role, SessionRecord, UserRecord,
};

#[async_trait]
pub trait Repository: Send + Sync {
    async fn ping(&self) -> Result<(), ApiError>;

    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, ApiError>;
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, ApiError>;
    async fn list_users(&self) -> Result<Vec<UserRecord>, ApiError>;
    async fn has_users(&self) -> Result<bool, ApiError>;
    async fn create_first_user(&self, user: &UserRecord) -> Result<(), ApiError>;
    async fn create_user(&self, user: &UserRecord) -> Result<(), ApiError>;
    async fn update_user(
        &self,
        id: Uuid,
        role: Option<Role>,
        permissions: Option<Vec<Permission>>,
        active: Option<bool>,
    ) -> Result<Option<UserRecord>, ApiError>;
    async fn update_password(&self, id: Uuid, hash: &str) -> Result<(), ApiError>;
    async fn set_user_active(&self, id: Uuid, active: bool) -> Result<(), ApiError>;
    async fn set_totp(&self, id: Uuid, enabled: bool, enc: Option<Vec<u8>>)
        -> Result<(), ApiError>;
    async fn set_pending_totp(
        &self,
        id: Uuid,
        enc: Vec<u8>,
        expires: DateTime<Utc>,
    ) -> Result<(), ApiError>;
    async fn clear_pending_totp(&self, id: Uuid) -> Result<(), ApiError>;

    async fn create_session(&self, session: &SessionRecord) -> Result<(), ApiError>;
    async fn find_session_by_hash(&self, hash: &str) -> Result<Option<SessionRecord>, ApiError>;
    async fn find_session_by_id(&self, id: Uuid) -> Result<Option<SessionRecord>, ApiError>;
    async fn revoke_session(&self, id: Uuid) -> Result<(), ApiError>;
    async fn revoke_all_sessions(&self, user_id: Uuid) -> Result<(), ApiError>;

    async fn replace_recovery_codes(
        &self,
        user_id: Uuid,
        hashes: Vec<String>,
    ) -> Result<(), ApiError>;
    async fn find_recovery(
        &self,
        user_id: Uuid,
        hash: &str,
    ) -> Result<Option<RecoveryCodeRecord>, ApiError>;
    async fn mark_recovery_used(&self, id: Uuid) -> Result<bool, ApiError>;

    async fn append_audit(
        &self,
        user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
    ) -> Result<(), ApiError>;

    async fn create_challenge(&self, challenge: &Challenge) -> Result<(), ApiError>;
    async fn get_challenge(&self, id: Uuid) -> Result<Option<Challenge>, ApiError>;
    async fn delete_challenge(&self, id: Uuid) -> Result<(), ApiError>;
}

pub type SharedRepo = Arc<dyn Repository>;

/* ================= インメモリ実装 (テスト / 開発) ================= */
#[derive(Default)]
struct MemInner {
    users: HashMap<Uuid, UserRecord>,
    sessions: HashMap<Uuid, SessionRecord>,
    recovery: HashMap<Uuid, RecoveryCodeRecord>,
    challenges: HashMap<Uuid, Challenge>,
    pub audit: Vec<AuditRecord>,
}

#[derive(Default, Clone)]
pub struct MemoryRepo {
    inner: Arc<Mutex<MemInner>>,
}

impl MemoryRepo {
    pub fn new() -> Self {
        Self::default()
    }
    pub async fn audit_log(&self) -> Vec<AuditRecord> {
        self.inner.lock().await.audit.clone()
    }
}

#[async_trait]
impl Repository for MemoryRepo {
    async fn ping(&self) -> Result<(), ApiError> {
        Ok(())
    }
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, ApiError> {
        let g = self.inner.lock().await;
        Ok(g.users
            .values()
            .find(|u| u.email.eq_ignore_ascii_case(email))
            .cloned())
    }
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, ApiError> {
        Ok(self.inner.lock().await.users.get(&id).cloned())
    }
    async fn list_users(&self) -> Result<Vec<UserRecord>, ApiError> {
        let mut users: Vec<_> = self.inner.lock().await.users.values().cloned().collect();
        users.sort_by(|a, b| a.email.cmp(&b.email));
        Ok(users)
    }
    async fn has_users(&self) -> Result<bool, ApiError> {
        Ok(!self.inner.lock().await.users.is_empty())
    }
    async fn create_first_user(&self, user: &UserRecord) -> Result<(), ApiError> {
        let mut data = self.inner.lock().await;
        if !data.users.is_empty() {
            return Err(crate::setup::already_initialized());
        }
        data.users.insert(user.id, user.clone());
        Ok(())
    }
    async fn create_user(&self, user: &UserRecord) -> Result<(), ApiError> {
        self.inner.lock().await.users.insert(user.id, user.clone());
        Ok(())
    }
    async fn update_user(
        &self,
        id: Uuid,
        role: Option<Role>,
        permissions: Option<Vec<Permission>>,
        active: Option<bool>,
    ) -> Result<Option<UserRecord>, ApiError> {
        let mut data = self.inner.lock().await;
        let Some(user) = data.users.get_mut(&id) else {
            return Ok(None);
        };
        user.role = role.unwrap_or(user.role);
        if !user.role.can_admin() {
            user.permissions.clear();
        } else if let Some(permissions) = permissions {
            user.permissions = permissions;
        }
        user.is_active = active.unwrap_or(user.is_active);
        user.updated_at = Utc::now();
        Ok(Some(user.clone()))
    }
    async fn update_password(&self, id: Uuid, hash: &str) -> Result<(), ApiError> {
        if let Some(u) = self.inner.lock().await.users.get_mut(&id) {
            u.password_hash = hash.to_owned();
            u.updated_at = Utc::now();
        }
        Ok(())
    }
    async fn set_user_active(&self, id: Uuid, active: bool) -> Result<(), ApiError> {
        if let Some(u) = self.inner.lock().await.users.get_mut(&id) {
            u.is_active = active;
        }
        Ok(())
    }
    async fn set_totp(
        &self,
        id: Uuid,
        enabled: bool,
        enc: Option<Vec<u8>>,
    ) -> Result<(), ApiError> {
        if let Some(u) = self.inner.lock().await.users.get_mut(&id) {
            u.totp_enabled = enabled;
            u.totp_secret_enc = enc;
            u.totp_pending_enc = None;
            u.totp_pending_expires = None;
        }
        Ok(())
    }
    async fn set_pending_totp(
        &self,
        id: Uuid,
        enc: Vec<u8>,
        expires: DateTime<Utc>,
    ) -> Result<(), ApiError> {
        if let Some(u) = self.inner.lock().await.users.get_mut(&id) {
            u.totp_pending_enc = Some(enc);
            u.totp_pending_expires = Some(expires);
        }
        Ok(())
    }
    async fn clear_pending_totp(&self, id: Uuid) -> Result<(), ApiError> {
        if let Some(u) = self.inner.lock().await.users.get_mut(&id) {
            u.totp_pending_enc = None;
            u.totp_pending_expires = None;
        }
        Ok(())
    }
    async fn create_session(&self, session: &SessionRecord) -> Result<(), ApiError> {
        self.inner
            .lock()
            .await
            .sessions
            .insert(session.id, session.clone());
        Ok(())
    }
    async fn find_session_by_hash(&self, hash: &str) -> Result<Option<SessionRecord>, ApiError> {
        Ok(self
            .inner
            .lock()
            .await
            .sessions
            .values()
            .find(|s| s.refresh_token_hash == hash)
            .cloned())
    }
    async fn find_session_by_id(&self, id: Uuid) -> Result<Option<SessionRecord>, ApiError> {
        Ok(self.inner.lock().await.sessions.get(&id).cloned())
    }
    async fn revoke_session(&self, id: Uuid) -> Result<(), ApiError> {
        if let Some(s) = self.inner.lock().await.sessions.get_mut(&id) {
            s.revoked_at = Some(Utc::now());
        }
        Ok(())
    }
    async fn revoke_all_sessions(&self, user_id: Uuid) -> Result<(), ApiError> {
        let mut g = self.inner.lock().await;
        for s in g.sessions.values_mut().filter(|s| s.user_id == user_id) {
            s.revoked_at = Some(Utc::now());
        }
        Ok(())
    }
    async fn replace_recovery_codes(
        &self,
        user_id: Uuid,
        hashes: Vec<String>,
    ) -> Result<(), ApiError> {
        let mut g = self.inner.lock().await;
        g.recovery.retain(|_, r| r.user_id != user_id);
        for hash in hashes {
            let rec = RecoveryCodeRecord {
                id: Uuid::new_v4(),
                user_id,
                code_hash: hash,
                used_at: None,
                created_at: Utc::now(),
            };
            g.recovery.insert(rec.id, rec);
        }
        Ok(())
    }
    async fn find_recovery(
        &self,
        user_id: Uuid,
        hash: &str,
    ) -> Result<Option<RecoveryCodeRecord>, ApiError> {
        Ok(self
            .inner
            .lock()
            .await
            .recovery
            .values()
            .find(|r| r.user_id == user_id && r.code_hash == hash)
            .cloned())
    }
    async fn mark_recovery_used(&self, id: Uuid) -> Result<bool, ApiError> {
        if let Some(r) = self.inner.lock().await.recovery.get_mut(&id) {
            if r.used_at.is_some() {
                return Ok(false);
            }
            r.used_at = Some(Utc::now());
            return Ok(true);
        }
        Ok(false)
    }
    async fn append_audit(
        &self,
        user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
    ) -> Result<(), ApiError> {
        self.inner.lock().await.audit.push(AuditRecord {
            id: Uuid::new_v4(),
            user_id,
            action: action.to_owned(),
            result: result.to_owned(),
            request_id: request_id.to_owned(),
            created_at: Utc::now(),
        });
        Ok(())
    }
    async fn create_challenge(&self, challenge: &Challenge) -> Result<(), ApiError> {
        self.inner
            .lock()
            .await
            .challenges
            .insert(challenge.id, challenge.clone());
        Ok(())
    }
    async fn get_challenge(&self, id: Uuid) -> Result<Option<Challenge>, ApiError> {
        Ok(self.inner.lock().await.challenges.get(&id).cloned())
    }
    async fn delete_challenge(&self, id: Uuid) -> Result<(), ApiError> {
        self.inner.lock().await.challenges.remove(&id);
        Ok(())
    }
}

/* ================= Heroku Postgres 実装 (SQLx) ================= */
#[derive(Clone)]
pub struct PgRepo {
    pool: PgPool,
}

impl PgRepo {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
    fn db_err(error: sqlx::Error) -> ApiError {
        tracing::error!(error = %error, "database error");
        ApiError::unavailable("DATABASE_UNAVAILABLE", "Database is unavailable.")
    }
}

#[async_trait]
impl Repository for PgRepo {
    async fn ping(&self) -> Result<(), ApiError> {
        sqlx::query("SELECT 1")
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn find_user_by_email(&self, email: &str) -> Result<Option<UserRecord>, ApiError> {
        sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE LOWER(email) = LOWER($1)")
            .bind(email)
            .fetch_optional(&self.pool)
            .await
            .map(|row| row.map(UserRecord::from))
            .map_err(Self::db_err)
    }
    async fn find_user_by_id(&self, id: Uuid) -> Result<Option<UserRecord>, ApiError> {
        sqlx::query_as::<_, UserRow>("SELECT * FROM users WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map(|row| row.map(UserRecord::from))
            .map_err(Self::db_err)
    }
    async fn list_users(&self) -> Result<Vec<UserRecord>, ApiError> {
        sqlx::query_as::<_, UserRow>("SELECT * FROM users ORDER BY email")
            .fetch_all(&self.pool)
            .await
            .map(|rows| rows.into_iter().map(UserRecord::from).collect())
            .map_err(Self::db_err)
    }
    async fn has_users(&self) -> Result<bool, ApiError> {
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM users)")
            .fetch_one(&self.pool)
            .await
            .map_err(Self::db_err)
    }
    async fn create_first_user(&self, user: &UserRecord) -> Result<(), ApiError> {
        let mut tx = self.pool.begin().await.map_err(Self::db_err)?;
        // Serialize setup across API instances and the CLI, including competing inserts.
        sqlx::query("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE")
            .execute(&mut *tx)
            .await
            .map_err(Self::db_err)?;
        if sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM users)")
            .fetch_one(&mut *tx)
            .await
            .map_err(Self::db_err)?
        {
            return Err(crate::setup::already_initialized());
        }
        insert_user(&mut tx, user).await?;
        tx.commit().await.map_err(Self::db_err)
    }
    async fn create_user(&self, u: &UserRecord) -> Result<(), ApiError> {
        insert_user(&mut *self.pool.acquire().await.map_err(Self::db_err)?, u).await
    }
    async fn update_user(
        &self,
        id: Uuid,
        role: Option<Role>,
        permissions: Option<Vec<Permission>>,
        active: Option<bool>,
    ) -> Result<Option<UserRecord>, ApiError> {
        let permissions = permissions.map(|items| {
            items
                .into_iter()
                .map(Permission::as_str)
                .collect::<Vec<_>>()
        });
        sqlx::query_as::<_, UserRow>(
            "UPDATE users SET
                role = COALESCE($2, role),
                permissions = CASE WHEN COALESCE($2, role) = 'administrator'
                    THEN COALESCE($3, permissions) ELSE '{}' END,
                is_active = COALESCE($4, is_active),
                updated_at = NOW()
             WHERE id = $1 RETURNING *",
        )
        .bind(id)
        .bind(role.map(Role::as_str))
        .bind(permissions)
        .bind(active)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(UserRecord::from))
        .map_err(Self::db_err)
    }
    async fn update_password(&self, id: Uuid, hash: &str) -> Result<(), ApiError> {
        sqlx::query("UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1")
            .bind(id)
            .bind(hash)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn set_user_active(&self, id: Uuid, active: bool) -> Result<(), ApiError> {
        sqlx::query("UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1")
            .bind(id)
            .bind(active)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn set_totp(
        &self,
        id: Uuid,
        enabled: bool,
        enc: Option<Vec<u8>>,
    ) -> Result<(), ApiError> {
        sqlx::query(
            "UPDATE users SET totp_enabled = $2, totp_secret_enc = $3, totp_pending_enc = NULL, totp_pending_expires = NULL, updated_at = NOW() WHERE id = $1",
        )
        .bind(id).bind(enabled).bind(enc).execute(&self.pool).await.map_err(Self::db_err)?;
        Ok(())
    }
    async fn set_pending_totp(
        &self,
        id: Uuid,
        enc: Vec<u8>,
        expires: DateTime<Utc>,
    ) -> Result<(), ApiError> {
        sqlx::query("UPDATE users SET totp_pending_enc = $2, totp_pending_expires = $3, updated_at = NOW() WHERE id = $1")
            .bind(id).bind(enc).bind(expires).execute(&self.pool).await.map_err(Self::db_err)?;
        Ok(())
    }
    async fn clear_pending_totp(&self, id: Uuid) -> Result<(), ApiError> {
        sqlx::query(
            "UPDATE users SET totp_pending_enc = NULL, totp_pending_expires = NULL WHERE id = $1",
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn create_session(&self, s: &SessionRecord) -> Result<(), ApiError> {
        sqlx::query("INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at, revoked_at, created_at) VALUES ($1,$2,$3,$4,$5,$6)")
            .bind(s.id).bind(s.user_id).bind(&s.refresh_token_hash).bind(s.expires_at).bind(s.revoked_at).bind(s.created_at)
            .execute(&self.pool).await.map_err(Self::db_err)?;
        Ok(())
    }
    async fn find_session_by_hash(&self, hash: &str) -> Result<Option<SessionRecord>, ApiError> {
        sqlx::query_as::<_, SessionRow>("SELECT * FROM sessions WHERE refresh_token_hash = $1")
            .bind(hash)
            .fetch_optional(&self.pool)
            .await
            .map(|row| row.map(SessionRecord::from))
            .map_err(Self::db_err)
    }
    async fn find_session_by_id(&self, id: Uuid) -> Result<Option<SessionRecord>, ApiError> {
        sqlx::query_as::<_, SessionRow>("SELECT * FROM sessions WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map(|row| row.map(SessionRecord::from))
            .map_err(Self::db_err)
    }
    async fn revoke_session(&self, id: Uuid) -> Result<(), ApiError> {
        sqlx::query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn revoke_all_sessions(&self, user_id: Uuid) -> Result<(), ApiError> {
        sqlx::query(
            "UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
        )
        .bind(user_id)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn replace_recovery_codes(
        &self,
        user_id: Uuid,
        hashes: Vec<String>,
    ) -> Result<(), ApiError> {
        let mut tx = self.pool.begin().await.map_err(Self::db_err)?;
        sqlx::query("DELETE FROM recovery_codes WHERE user_id = $1")
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(Self::db_err)?;
        for hash in hashes {
            sqlx::query("INSERT INTO recovery_codes (id, user_id, code_hash, created_at) VALUES ($1,$2,$3,NOW())")
                .bind(Uuid::new_v4()).bind(user_id).bind(hash).execute(&mut *tx).await.map_err(Self::db_err)?;
        }
        tx.commit().await.map_err(Self::db_err)?;
        Ok(())
    }
    async fn find_recovery(
        &self,
        user_id: Uuid,
        hash: &str,
    ) -> Result<Option<RecoveryCodeRecord>, ApiError> {
        sqlx::query_as::<_, RecoveryRow>(
            "SELECT * FROM recovery_codes WHERE user_id = $1 AND code_hash = $2",
        )
        .bind(user_id)
        .bind(hash)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(RecoveryCodeRecord::from))
        .map_err(Self::db_err)
    }
    async fn mark_recovery_used(&self, id: Uuid) -> Result<bool, ApiError> {
        let result = sqlx::query(
            "UPDATE recovery_codes SET used_at = NOW() WHERE id = $1 AND used_at IS NULL",
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(result.rows_affected() == 1)
    }
    async fn append_audit(
        &self,
        user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
    ) -> Result<(), ApiError> {
        sqlx::query("INSERT INTO audit_logs (id, user_id, action, result, request_id, created_at) VALUES ($1,$2,$3,$4,$5,NOW())")
            .bind(Uuid::new_v4()).bind(user_id).bind(action).bind(result).bind(request_id)
            .execute(&self.pool).await.map_err(Self::db_err)?;
        Ok(())
    }
    async fn create_challenge(&self, c: &Challenge) -> Result<(), ApiError> {
        sqlx::query("INSERT INTO auth_challenges (id, user_id, expires_at) VALUES ($1,$2,$3)")
            .bind(c.id)
            .bind(c.user_id)
            .bind(c.expires_at)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn get_challenge(&self, id: Uuid) -> Result<Option<Challenge>, ApiError> {
        sqlx::query_as::<_, ChallengeRow>("SELECT * FROM auth_challenges WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map(|row| {
                row.map(|r| Challenge {
                    id: r.id,
                    user_id: r.user_id,
                    expires_at: r.expires_at,
                })
            })
            .map_err(Self::db_err)
    }
    async fn delete_challenge(&self, id: Uuid) -> Result<(), ApiError> {
        sqlx::query("DELETE FROM auth_challenges WHERE id = $1")
            .bind(id)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
}

/* ---- SQLx 行マッピング ---- */
#[derive(sqlx::FromRow)]
struct UserRow {
    id: Uuid,
    email: String,
    password_hash: String,
    role: String,
    permissions: Vec<String>,
    is_active: bool,
    totp_enabled: bool,
    totp_secret_enc: Option<Vec<u8>>,
    totp_pending_enc: Option<Vec<u8>>,
    totp_pending_expires: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}
impl From<UserRow> for UserRecord {
    fn from(r: UserRow) -> Self {
        Self {
            id: r.id,
            email: r.email,
            password_hash: r.password_hash,
            role: Role::parse(&r.role).unwrap_or(Role::Viewer),
            permissions: r
                .permissions
                .iter()
                .filter_map(|value| Permission::parse(value))
                .collect(),
            is_active: r.is_active,
            totp_enabled: r.totp_enabled,
            totp_secret_enc: r.totp_secret_enc,
            totp_pending_enc: r.totp_pending_enc,
            totp_pending_expires: r.totp_pending_expires,
            created_at: r.created_at,
            updated_at: r.updated_at,
        }
    }
}
#[derive(sqlx::FromRow)]
struct SessionRow {
    id: Uuid,
    user_id: Uuid,
    refresh_token_hash: String,
    expires_at: DateTime<Utc>,
    revoked_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}
impl From<SessionRow> for SessionRecord {
    fn from(r: SessionRow) -> Self {
        Self {
            id: r.id,
            user_id: r.user_id,
            refresh_token_hash: r.refresh_token_hash,
            expires_at: r.expires_at,
            revoked_at: r.revoked_at,
            created_at: r.created_at,
        }
    }
}
#[derive(sqlx::FromRow)]
struct RecoveryRow {
    id: Uuid,
    user_id: Uuid,
    code_hash: String,
    used_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}
impl From<RecoveryRow> for RecoveryCodeRecord {
    fn from(r: RecoveryRow) -> Self {
        Self {
            id: r.id,
            user_id: r.user_id,
            code_hash: r.code_hash,
            used_at: r.used_at,
            created_at: r.created_at,
        }
    }
}
#[derive(sqlx::FromRow)]
struct ChallengeRow {
    id: Uuid,
    user_id: Uuid,
    expires_at: DateTime<Utc>,
}

/// テスト・開発用シードユーザー (本番では CLI / migrate で作成 §11.3)
pub async fn seed_dev_user(
    repo: &dyn Repository,
    email: &str,
    password: &str,
    role: Role,
    permissions: Vec<Permission>,
) -> Result<Uuid, ApiError> {
    if let Some(existing) = repo.find_user_by_email(email).await? {
        return Ok(existing.id);
    }
    let id = Uuid::new_v4();
    let now = Utc::now();
    repo.create_user(&UserRecord {
        id,
        email: email.to_owned(),
        password_hash: crate::security::hash_password(password)?,
        role,
        permissions,
        is_active: true,
        totp_enabled: false,
        totp_secret_enc: None,
        totp_pending_enc: None,
        totp_pending_expires: None,
        created_at: now,
        updated_at: now,
    })
    .await?;
    Ok(id)
}

/// チャレンジ有効期限 (§4.6: 5分)
pub fn challenge_expiry() -> DateTime<Utc> {
    Utc::now() + Duration::minutes(5)
}

async fn insert_user(connection: &mut sqlx::PgConnection, u: &UserRecord) -> Result<(), ApiError> {
    sqlx::query(
            "INSERT INTO users (id, email, password_hash, role, is_active, totp_enabled, totp_secret_enc, created_at, updated_at, permissions)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        )
        .bind(u.id).bind(&u.email).bind(&u.password_hash).bind(u.role.as_str())
        .bind(u.is_active).bind(u.totp_enabled).bind(&u.totp_secret_enc)
        .bind(u.created_at).bind(u.updated_at)
        .bind(u.permissions.iter().map(|permission| permission.as_str()).collect::<Vec<_>>())
        .execute(connection).await.map_err(PgRepo::db_err)?;
    Ok(())
}
