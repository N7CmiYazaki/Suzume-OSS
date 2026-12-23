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
    AuditRecord, Challenge, PasskeyRecord, Permission, RecoveryRequest, RecoveryStatus, Role,
    SecurityNotification, SessionRecord, UserRecord, WebauthnChallenge,
};

#[async_trait]
pub trait Repository: Send + Sync {
    fn pool(&self) -> Option<&PgPool> {
        None
    }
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
    async fn list_active_sessions(&self, user_id: Uuid) -> Result<Vec<SessionRecord>, ApiError>;
    async fn revoke_session(&self, id: Uuid) -> Result<(), ApiError>;
    async fn revoke_all_sessions(&self, user_id: Uuid) -> Result<(), ApiError>;

    async fn list_passkeys(&self, user_id: Uuid) -> Result<Vec<PasskeyRecord>, ApiError>;
    async fn create_passkey(&self, passkey: &PasskeyRecord) -> Result<(), ApiError>;
    async fn update_passkey_credential(
        &self,
        passkey_id: Uuid,
        credential: serde_json::Value,
    ) -> Result<(), ApiError>;
    async fn delete_passkey(
        &self,
        user_id: Uuid,
        passkey_id: Uuid,
    ) -> Result<Option<String>, ApiError>;

    async fn create_webauthn_challenge(
        &self,
        challenge: &WebauthnChallenge,
    ) -> Result<(), ApiError>;
    async fn take_webauthn_challenge(
        &self,
        id: Uuid,
        flow: &str,
    ) -> Result<Option<WebauthnChallenge>, ApiError>;

    async fn create_recovery_request(&self, request: &RecoveryRequest) -> Result<(), ApiError>;
    async fn list_recovery_requests(&self) -> Result<Vec<RecoveryRequest>, ApiError>;
    async fn find_recovery_request(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError>;
    async fn approve_recovery(
        &self,
        id: Uuid,
        actor_id: Uuid,
        method: &str,
        notes: &str,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<Option<RecoveryRequest>, ApiError>;
    async fn reject_recovery(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError>;
    async fn complete_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
    ) -> Result<Option<Uuid>, ApiError>;

    async fn create_notification(
        &self,
        notification: &SecurityNotification,
    ) -> Result<(), ApiError>;
    async fn list_notifications(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<SecurityNotification>, ApiError>;
    async fn mark_notification_read(
        &self,
        user_id: Uuid,
        notification_id: Uuid,
    ) -> Result<bool, ApiError>;

    async fn append_audit(
        &self,
        user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
    ) -> Result<(), ApiError>;
    async fn append_security_audit(
        &self,
        actor_id: Option<Uuid>,
        target_user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
        metadata: serde_json::Value,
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
    challenges: HashMap<Uuid, Challenge>,
    passkeys: HashMap<Uuid, PasskeyRecord>,
    webauthn_challenges: HashMap<Uuid, WebauthnChallenge>,
    recovery_requests: HashMap<Uuid, RecoveryRequest>,
    notifications: HashMap<Uuid, SecurityNotification>,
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
    async fn list_active_sessions(&self, user_id: Uuid) -> Result<Vec<SessionRecord>, ApiError> {
        let now = Utc::now();
        let mut sessions: Vec<_> = self
            .inner
            .lock()
            .await
            .sessions
            .values()
            .filter(|session| {
                session.user_id == user_id
                    && session.revoked_at.is_none()
                    && session.expires_at >= now
            })
            .cloned()
            .collect();
        sessions.sort_by(|a, b| b.last_seen_at.cmp(&a.last_seen_at));
        Ok(sessions)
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
    async fn list_passkeys(&self, user_id: Uuid) -> Result<Vec<PasskeyRecord>, ApiError> {
        let mut passkeys: Vec<_> = self
            .inner
            .lock()
            .await
            .passkeys
            .values()
            .filter(|passkey| passkey.user_id == user_id)
            .cloned()
            .collect();
        passkeys.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        Ok(passkeys)
    }
    async fn create_passkey(&self, passkey: &PasskeyRecord) -> Result<(), ApiError> {
        let mut data = self.inner.lock().await;
        if data
            .passkeys
            .values()
            .any(|existing| existing.credential_id == passkey.credential_id)
        {
            return Err(ApiError::conflict(
                "PASSKEY_ALREADY_REGISTERED",
                "This passkey is already registered.",
            ));
        }
        data.passkeys.insert(passkey.id, passkey.clone());
        Ok(())
    }
    async fn update_passkey_credential(
        &self,
        passkey_id: Uuid,
        credential: serde_json::Value,
    ) -> Result<(), ApiError> {
        if let Some(passkey) = self.inner.lock().await.passkeys.get_mut(&passkey_id) {
            passkey.credential = credential;
            passkey.last_used_at = Some(Utc::now());
        }
        Ok(())
    }
    async fn delete_passkey(
        &self,
        user_id: Uuid,
        passkey_id: Uuid,
    ) -> Result<Option<String>, ApiError> {
        let mut data = self.inner.lock().await;
        let name = data
            .passkeys
            .get(&passkey_id)
            .filter(|passkey| passkey.user_id == user_id)
            .map(|passkey| passkey.name.clone());
        if name.is_some() {
            data.passkeys.remove(&passkey_id);
        }
        Ok(name)
    }
    async fn create_webauthn_challenge(
        &self,
        challenge: &WebauthnChallenge,
    ) -> Result<(), ApiError> {
        self.inner
            .lock()
            .await
            .webauthn_challenges
            .insert(challenge.id, challenge.clone());
        Ok(())
    }
    async fn take_webauthn_challenge(
        &self,
        id: Uuid,
        flow: &str,
    ) -> Result<Option<WebauthnChallenge>, ApiError> {
        let mut data = self.inner.lock().await;
        let Some(challenge) = data.webauthn_challenges.remove(&id) else {
            return Ok(None);
        };
        Ok((challenge.flow == flow && challenge.expires_at >= Utc::now()).then_some(challenge))
    }
    async fn create_recovery_request(&self, request: &RecoveryRequest) -> Result<(), ApiError> {
        self.inner
            .lock()
            .await
            .recovery_requests
            .insert(request.id, request.clone());
        Ok(())
    }
    async fn list_recovery_requests(&self) -> Result<Vec<RecoveryRequest>, ApiError> {
        let mut requests: Vec<_> = self
            .inner
            .lock()
            .await
            .recovery_requests
            .values()
            .cloned()
            .collect();
        requests.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        Ok(requests)
    }
    async fn find_recovery_request(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError> {
        Ok(self.inner.lock().await.recovery_requests.get(&id).cloned())
    }
    async fn approve_recovery(
        &self,
        id: Uuid,
        actor_id: Uuid,
        method: &str,
        notes: &str,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<Option<RecoveryRequest>, ApiError> {
        let mut data = self.inner.lock().await;
        let Some(request) = data.recovery_requests.get_mut(&id) else {
            return Ok(None);
        };
        if request.status != RecoveryStatus::PendingVerification {
            return Ok(None);
        }
        request.status = RecoveryStatus::Approved;
        request.identity_method = Some(method.to_owned());
        request.identity_notes = Some(notes.to_owned());
        request.approved_by = Some(actor_id);
        request.recovery_token_hash = Some(token_hash.to_owned());
        request.expires_at = expires_at;
        request.verified_at = Some(Utc::now());
        Ok(Some(request.clone()))
    }
    async fn reject_recovery(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError> {
        let mut data = self.inner.lock().await;
        let Some(request) = data.recovery_requests.get_mut(&id) else {
            return Ok(None);
        };
        if request.status != RecoveryStatus::PendingVerification {
            return Ok(None);
        }
        request.status = RecoveryStatus::Rejected;
        Ok(Some(request.clone()))
    }
    async fn complete_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
    ) -> Result<Option<Uuid>, ApiError> {
        let mut data = self.inner.lock().await;
        let request = data.recovery_requests.values_mut().find(|request| {
            request.status == RecoveryStatus::Approved
                && request.recovery_token_hash.as_deref() == Some(token_hash)
                && request.expires_at >= Utc::now()
        });
        let Some(request) = request else {
            return Ok(None);
        };
        let user_id = request.user_id;
        request.status = RecoveryStatus::Completed;
        request.recovery_token_hash = None;
        request.completed_at = Some(Utc::now());
        if let Some(user) = data.users.get_mut(&user_id) {
            user.password_hash = password_hash.to_owned();
            user.totp_enabled = false;
            user.totp_secret_enc = None;
            user.totp_pending_enc = None;
            user.totp_pending_expires = None;
            user.updated_at = Utc::now();
        }
        data.passkeys
            .retain(|_, passkey| passkey.user_id != user_id);
        for session in data
            .sessions
            .values_mut()
            .filter(|session| session.user_id == user_id)
        {
            session.revoked_at = Some(Utc::now());
        }
        Ok(Some(user_id))
    }
    async fn create_notification(
        &self,
        notification: &SecurityNotification,
    ) -> Result<(), ApiError> {
        self.inner
            .lock()
            .await
            .notifications
            .insert(notification.id, notification.clone());
        Ok(())
    }
    async fn list_notifications(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<SecurityNotification>, ApiError> {
        let mut notifications: Vec<_> = self
            .inner
            .lock()
            .await
            .notifications
            .values()
            .filter(|notification| notification.user_id == user_id)
            .cloned()
            .collect();
        notifications.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        notifications.truncate(limit.max(0) as usize);
        Ok(notifications)
    }
    async fn mark_notification_read(
        &self,
        user_id: Uuid,
        notification_id: Uuid,
    ) -> Result<bool, ApiError> {
        let mut data = self.inner.lock().await;
        let Some(notification) = data.notifications.get_mut(&notification_id) else {
            return Ok(false);
        };
        if notification.user_id != user_id {
            return Ok(false);
        }
        notification.read_at = Some(Utc::now());
        Ok(true)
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
            actor_id: user_id,
            target_user_id: None,
            metadata: serde_json::json!({}),
            created_at: Utc::now(),
        });
        Ok(())
    }
    async fn append_security_audit(
        &self,
        actor_id: Option<Uuid>,
        target_user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
        metadata: serde_json::Value,
    ) -> Result<(), ApiError> {
        self.inner.lock().await.audit.push(AuditRecord {
            id: Uuid::new_v4(),
            user_id: actor_id.or(target_user_id),
            action: action.to_owned(),
            result: result.to_owned(),
            request_id: request_id.to_owned(),
            actor_id,
            target_user_id,
            metadata,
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
    fn pool(&self) -> Option<&PgPool> {
        Some(&self.pool)
    }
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
                custom_role = CASE WHEN $2 IS NULL THEN custom_role END,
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
        sqlx::query("INSERT INTO sessions (id, user_id, refresh_token_hash, device_name, last_seen_at, expires_at, revoked_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(s.id).bind(s.user_id).bind(&s.refresh_token_hash).bind(&s.device_name).bind(s.last_seen_at).bind(s.expires_at).bind(s.revoked_at).bind(s.created_at)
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
    async fn list_active_sessions(&self, user_id: Uuid) -> Result<Vec<SessionRecord>, ApiError> {
        sqlx::query_as::<_, SessionRow>(
            "SELECT * FROM sessions
             WHERE user_id = $1 AND revoked_at IS NULL AND expires_at >= NOW()
             ORDER BY last_seen_at DESC",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
        .map(|rows| rows.into_iter().map(SessionRecord::from).collect())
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
    async fn list_passkeys(&self, user_id: Uuid) -> Result<Vec<PasskeyRecord>, ApiError> {
        sqlx::query_as::<_, PasskeyRow>(
            "SELECT * FROM passkeys WHERE user_id = $1 ORDER BY created_at",
        )
        .bind(user_id)
        .fetch_all(&self.pool)
        .await
        .map(|rows| rows.into_iter().map(PasskeyRecord::from).collect())
        .map_err(Self::db_err)
    }
    async fn create_passkey(&self, passkey: &PasskeyRecord) -> Result<(), ApiError> {
        sqlx::query(
            "INSERT INTO passkeys
             (id, user_id, name, credential_id, credential, created_at, last_used_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)",
        )
        .bind(passkey.id)
        .bind(passkey.user_id)
        .bind(&passkey.name)
        .bind(&passkey.credential_id)
        .bind(&passkey.credential)
        .bind(passkey.created_at)
        .bind(passkey.last_used_at)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn update_passkey_credential(
        &self,
        passkey_id: Uuid,
        credential: serde_json::Value,
    ) -> Result<(), ApiError> {
        sqlx::query("UPDATE passkeys SET credential = $2, last_used_at = NOW() WHERE id = $1")
            .bind(passkey_id)
            .bind(credential)
            .execute(&self.pool)
            .await
            .map_err(Self::db_err)?;
        Ok(())
    }
    async fn delete_passkey(
        &self,
        user_id: Uuid,
        passkey_id: Uuid,
    ) -> Result<Option<String>, ApiError> {
        sqlx::query_scalar::<_, String>(
            "DELETE FROM passkeys WHERE id = $1 AND user_id = $2 RETURNING name",
        )
        .bind(passkey_id)
        .bind(user_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(Self::db_err)
    }
    async fn create_webauthn_challenge(
        &self,
        challenge: &WebauthnChallenge,
    ) -> Result<(), ApiError> {
        sqlx::query(
            "INSERT INTO webauthn_challenges
             (id, user_id, flow, state, expires_at, created_at)
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(challenge.id)
        .bind(challenge.user_id)
        .bind(&challenge.flow)
        .bind(&challenge.state)
        .bind(challenge.expires_at)
        .bind(challenge.created_at)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn take_webauthn_challenge(
        &self,
        id: Uuid,
        flow: &str,
    ) -> Result<Option<WebauthnChallenge>, ApiError> {
        sqlx::query_as::<_, WebauthnChallengeRow>(
            "DELETE FROM webauthn_challenges
             WHERE id = $1 AND flow = $2 AND expires_at >= NOW()
             RETURNING *",
        )
        .bind(id)
        .bind(flow)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(WebauthnChallenge::from))
        .map_err(Self::db_err)
    }
    async fn create_recovery_request(&self, request: &RecoveryRequest) -> Result<(), ApiError> {
        sqlx::query(
            "INSERT INTO recovery_requests
             (id, user_id, status, details, expires_at, created_at)
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(request.id)
        .bind(request.user_id)
        .bind(request.status.as_str())
        .bind(&request.details)
        .bind(request.expires_at)
        .bind(request.created_at)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn list_recovery_requests(&self) -> Result<Vec<RecoveryRequest>, ApiError> {
        sqlx::query_as::<_, RecoveryRow>("SELECT * FROM recovery_requests ORDER BY created_at DESC")
            .fetch_all(&self.pool)
            .await
            .map(|rows| rows.into_iter().map(RecoveryRequest::from).collect())
            .map_err(Self::db_err)
    }
    async fn find_recovery_request(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError> {
        sqlx::query_as::<_, RecoveryRow>("SELECT * FROM recovery_requests WHERE id = $1")
            .bind(id)
            .fetch_optional(&self.pool)
            .await
            .map(|row| row.map(RecoveryRequest::from))
            .map_err(Self::db_err)
    }
    async fn approve_recovery(
        &self,
        id: Uuid,
        actor_id: Uuid,
        method: &str,
        notes: &str,
        token_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<Option<RecoveryRequest>, ApiError> {
        sqlx::query_as::<_, RecoveryRow>(
            "UPDATE recovery_requests SET
                status = 'approved',
                identity_method = $2,
                identity_notes = $3,
                approved_by = $4,
                recovery_token_hash = $5,
                expires_at = $6,
                verified_at = NOW()
             WHERE id = $1 AND status = 'pending_verification'
             RETURNING *",
        )
        .bind(id)
        .bind(method)
        .bind(notes)
        .bind(actor_id)
        .bind(token_hash)
        .bind(expires_at)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(RecoveryRequest::from))
        .map_err(Self::db_err)
    }
    async fn reject_recovery(&self, id: Uuid) -> Result<Option<RecoveryRequest>, ApiError> {
        sqlx::query_as::<_, RecoveryRow>(
            "UPDATE recovery_requests SET status = 'rejected'
             WHERE id = $1 AND status = 'pending_verification'
             RETURNING *",
        )
        .bind(id)
        .fetch_optional(&self.pool)
        .await
        .map(|row| row.map(RecoveryRequest::from))
        .map_err(Self::db_err)
    }
    async fn complete_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
    ) -> Result<Option<Uuid>, ApiError> {
        let mut tx = self.pool.begin().await.map_err(Self::db_err)?;
        let user_id = sqlx::query_scalar::<_, Uuid>(
            "SELECT user_id FROM recovery_requests
             WHERE recovery_token_hash = $1 AND status = 'approved' AND expires_at >= NOW()
             FOR UPDATE",
        )
        .bind(token_hash)
        .fetch_optional(&mut *tx)
        .await
        .map_err(Self::db_err)?;
        let Some(user_id) = user_id else {
            return Ok(None);
        };
        sqlx::query(
            "UPDATE users SET password_hash = $2, totp_enabled = FALSE,
                totp_secret_enc = NULL, totp_pending_enc = NULL,
                totp_pending_expires = NULL, updated_at = NOW()
             WHERE id = $1",
        )
        .bind(user_id)
        .bind(password_hash)
        .execute(&mut *tx)
        .await
        .map_err(Self::db_err)?;
        sqlx::query("DELETE FROM passkeys WHERE user_id = $1")
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(Self::db_err)?;
        sqlx::query(
            "UPDATE sessions SET revoked_at = NOW()
             WHERE user_id = $1 AND revoked_at IS NULL",
        )
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(Self::db_err)?;
        sqlx::query(
            "UPDATE recovery_requests SET status = 'completed',
                recovery_token_hash = NULL, completed_at = NOW()
             WHERE recovery_token_hash = $1",
        )
        .bind(token_hash)
        .execute(&mut *tx)
        .await
        .map_err(Self::db_err)?;
        tx.commit().await.map_err(Self::db_err)?;
        Ok(Some(user_id))
    }
    async fn create_notification(
        &self,
        notification: &SecurityNotification,
    ) -> Result<(), ApiError> {
        sqlx::query(
            "INSERT INTO security_notifications
             (id, user_id, kind, message, read_at, created_at)
             VALUES ($1,$2,$3,$4,$5,$6)",
        )
        .bind(notification.id)
        .bind(notification.user_id)
        .bind(&notification.kind)
        .bind(&notification.message)
        .bind(notification.read_at)
        .bind(notification.created_at)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn list_notifications(
        &self,
        user_id: Uuid,
        limit: i64,
    ) -> Result<Vec<SecurityNotification>, ApiError> {
        sqlx::query_as::<_, NotificationRow>(
            "SELECT * FROM security_notifications
             WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2",
        )
        .bind(user_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map(|rows| rows.into_iter().map(SecurityNotification::from).collect())
        .map_err(Self::db_err)
    }
    async fn mark_notification_read(
        &self,
        user_id: Uuid,
        notification_id: Uuid,
    ) -> Result<bool, ApiError> {
        let result = sqlx::query(
            "UPDATE security_notifications SET read_at = COALESCE(read_at, NOW())
             WHERE id = $1 AND user_id = $2",
        )
        .bind(notification_id)
        .bind(user_id)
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
        sqlx::query(
            "INSERT INTO audit_logs
            (id, user_id, actor_id, action, result, request_id, created_at)
            VALUES ($1,$2,$2,$3,$4,$5,NOW())",
        )
        .bind(Uuid::new_v4())
        .bind(user_id)
        .bind(action)
        .bind(result)
        .bind(request_id)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
        Ok(())
    }
    async fn append_security_audit(
        &self,
        actor_id: Option<Uuid>,
        target_user_id: Option<Uuid>,
        action: &str,
        result: &str,
        request_id: &str,
        metadata: serde_json::Value,
    ) -> Result<(), ApiError> {
        sqlx::query(
            "INSERT INTO audit_logs
             (id, user_id, actor_id, target_user_id, action, result, request_id, metadata, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())",
        )
        .bind(Uuid::new_v4())
        .bind(actor_id.or(target_user_id))
        .bind(actor_id)
        .bind(target_user_id)
        .bind(action)
        .bind(result)
        .bind(request_id)
        .bind(metadata)
        .execute(&self.pool)
        .await
        .map_err(Self::db_err)?;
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
    device_name: String,
    last_seen_at: DateTime<Utc>,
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
            device_name: r.device_name,
            last_seen_at: r.last_seen_at,
            expires_at: r.expires_at,
            revoked_at: r.revoked_at,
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

#[derive(sqlx::FromRow)]
struct PasskeyRow {
    id: Uuid,
    user_id: Uuid,
    name: String,
    credential_id: Vec<u8>,
    credential: serde_json::Value,
    created_at: DateTime<Utc>,
    last_used_at: Option<DateTime<Utc>>,
}

impl From<PasskeyRow> for PasskeyRecord {
    fn from(row: PasskeyRow) -> Self {
        Self {
            id: row.id,
            user_id: row.user_id,
            name: row.name,
            credential_id: row.credential_id,
            credential: row.credential,
            created_at: row.created_at,
            last_used_at: row.last_used_at,
        }
    }
}

#[derive(sqlx::FromRow)]
struct WebauthnChallengeRow {
    id: Uuid,
    user_id: Uuid,
    flow: String,
    state: serde_json::Value,
    expires_at: DateTime<Utc>,
    created_at: DateTime<Utc>,
}

impl From<WebauthnChallengeRow> for WebauthnChallenge {
    fn from(row: WebauthnChallengeRow) -> Self {
        Self {
            id: row.id,
            user_id: row.user_id,
            flow: row.flow,
            state: row.state,
            expires_at: row.expires_at,
            created_at: row.created_at,
        }
    }
}

#[derive(sqlx::FromRow)]
struct RecoveryRow {
    id: Uuid,
    user_id: Uuid,
    status: String,
    details: String,
    identity_method: Option<String>,
    identity_notes: Option<String>,
    approved_by: Option<Uuid>,
    recovery_token_hash: Option<String>,
    expires_at: DateTime<Utc>,
    verified_at: Option<DateTime<Utc>>,
    completed_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}

impl From<RecoveryRow> for RecoveryRequest {
    fn from(row: RecoveryRow) -> Self {
        Self {
            id: row.id,
            user_id: row.user_id,
            status: RecoveryStatus::parse(&row.status).unwrap_or(RecoveryStatus::Expired),
            details: row.details,
            identity_method: row.identity_method,
            identity_notes: row.identity_notes,
            approved_by: row.approved_by,
            recovery_token_hash: row.recovery_token_hash,
            expires_at: row.expires_at,
            verified_at: row.verified_at,
            completed_at: row.completed_at,
            created_at: row.created_at,
        }
    }
}

#[derive(sqlx::FromRow)]
struct NotificationRow {
    id: Uuid,
    user_id: Uuid,
    kind: String,
    message: String,
    read_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}

impl From<NotificationRow> for SecurityNotification {
    fn from(row: NotificationRow) -> Self {
        Self {
            id: row.id,
            user_id: row.user_id,
            kind: row.kind,
            message: row.message,
            read_at: row.read_at,
            created_at: row.created_at,
        }
    }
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

pub(crate) async fn insert_user(
    connection: &mut sqlx::PgConnection,
    u: &UserRecord,
) -> Result<(), ApiError> {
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
