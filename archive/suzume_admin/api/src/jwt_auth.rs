//! JWT認証・認可 (仕様書 §10.2 / middleware/jwt_auth)
//! 権限チェックは必ずサーバー側で実施する。
use axum::http::HeaderMap;
use uuid::Uuid;

use crate::{
    errors::ApiError,
    models::Role,
    tokens::{role_of, verify_access_token},
    AppState,
};

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub id: Uuid,
    pub role: Role,
}

pub async fn require_auth(state: &AppState, headers: &HeaderMap) -> Result<AuthUser, ApiError> {
    let token = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .filter(|v| !v.is_empty())
        .ok_or_else(|| ApiError::unauthorized("AUTH_REQUIRED", "Authentication is required."))?;

    let claims = verify_access_token(&state.settings, token)?;
    let user_id = Uuid::parse_str(&claims.sub).map_err(|_| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;
    let session_id = Uuid::parse_str(&claims.sid).map_err(|_| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;

    // セッション失効確認 (§10.2)
    let session = state
        .repo
        .find_session_by_id(session_id)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized("AUTH_SESSION_REVOKED", "Session has been revoked.")
        })?;
    if session.revoked_at.is_some() || session.expires_at < chrono::Utc::now() {
        return Err(ApiError::unauthorized(
            "AUTH_SESSION_REVOKED",
            "Session has been revoked.",
        ));
    }

    let user = state.repo.find_user_by_id(user_id).await?.ok_or_else(|| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;
    if !user.is_active {
        return Err(ApiError::unauthorized(
            "AUTH_ACCOUNT_DISABLED",
            "Account is disabled.",
        ));
    }

    Ok(AuthUser {
        id: user.id,
        role: role_of(&claims),
    })
}

pub fn require_admin(user: &AuthUser) -> Result<(), ApiError> {
    if user.role.can_admin() {
        Ok(())
    } else {
        Err(ApiError::forbidden())
    }
}

pub fn require_super_admin(user: &AuthUser) -> Result<(), ApiError> {
    if user.role == Role::SuperAdmin {
        Ok(())
    } else {
        Err(ApiError::forbidden())
    }
}
