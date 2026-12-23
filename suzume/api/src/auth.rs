//! 認証API (仕様書 §7.2 / §8 / routes+handlers/auth)
use axum::{extract::State, http::HeaderMap, Json};
use chrono::{Duration, Utc};
use uuid::Uuid;
use validator::Validate;

use crate::{
    errors::{current_request_id, ApiError},
    jwt_auth::{require_admin, require_auth, require_permission},
    models::{Challenge, Permission, Role, SecurityNotification, SessionRecord, UserRecord},
    repo::challenge_expiry,
    schemas::{
        ChallengeResponse, DisabledResponse, EnrollConfirmRequest, EnrollRequest, EnrollResponse,
        Envelope, LoginRequest, LogoutRequest, MeResponse, PasswordChangeRequest,
        PasswordChangeResponse, RefreshRequest, RevokedResponse, SessionResponse, TokenResponse,
        TotpVerifyRequest,
    },
    security, tokens, totp, AppState,
};

const CHALLENGE_TTL_SECONDS: i64 = 300;
const PENDING_TOTP_MINUTES: i64 = 10;

/// ログイン試行制限 (§5.3): アカウント 5回/分 + IP 20回/分
async fn login_rate_ok(state: &AppState, email: &str, ip: &str) -> bool {
    state
        .limiter
        .check(&format!("login:acct:{email}"), 5, 60)
        .await
        && state.limiter.check(&format!("login:ip:{ip}"), 20, 60).await
}

fn device_name(headers: &HeaderMap) -> String {
    let user_agent = headers
        .get("user-agent")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    let os = if user_agent.contains("iPhone") {
        "iPhone"
    } else if user_agent.contains("iPad") {
        "iPad"
    } else if user_agent.contains("Android") {
        "Android"
    } else if user_agent.contains("Windows") {
        "Windows"
    } else if user_agent.contains("Macintosh") {
        "macOS"
    } else if user_agent.contains("Linux") {
        "Linux"
    } else {
        "不明なOS"
    };
    let browser = if user_agent.contains("Edg/") {
        "Edge"
    } else if user_agent.contains("OPR/") {
        "Opera"
    } else if user_agent.contains("Firefox/") {
        "Firefox"
    } else if user_agent.contains("Chrome/") {
        "Chrome"
    } else if user_agent.contains("Safari/") {
        "Safari"
    } else if user_agent.is_empty() {
        return "不明な端末".to_owned();
    } else {
        "ブラウザー"
    };
    format!("{os} の {browser}")
}

pub(crate) async fn issue_tokens(
    state: &AppState,
    user: &UserRecord,
    headers: &HeaderMap,
    previous: Option<&SessionRecord>,
) -> Result<TokenResponse, ApiError> {
    let now = Utc::now();
    let refresh_token = security::random_token(48);
    let session = SessionRecord {
        id: Uuid::new_v4(),
        user_id: user.id,
        refresh_token_hash: security::sha256_hex(&refresh_token),
        device_name: previous
            .map(|session| session.device_name.clone())
            .unwrap_or_else(|| device_name(headers)),
        last_seen_at: now,
        expires_at: now + Duration::seconds(state.settings.jwt_refresh_ttl),
        revoked_at: None,
        created_at: previous.map(|session| session.created_at).unwrap_or(now),
    };
    state.repo.create_session(&session).await?;
    let access_token = tokens::issue_access_token(&state.settings, user, session.id)?;
    Ok(TokenResponse {
        access_token,
        refresh_token,
        token_type: "Bearer".to_owned(),
        expires_in: state.settings.jwt_access_ttl,
    })
}

async fn load_challenge(state: &AppState, id: &str) -> Result<Challenge, ApiError> {
    let challenge_id = Uuid::parse_str(id).map_err(|_| {
        ApiError::unauthorized(
            "AUTH_CHALLENGE_INVALID",
            "Authentication challenge is invalid.",
        )
    })?;
    let challenge = state
        .repo
        .get_challenge(challenge_id)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized(
                "AUTH_CHALLENGE_INVALID",
                "Authentication challenge is invalid.",
            )
        })?;
    if challenge.expires_at < Utc::now() {
        state.repo.delete_challenge(challenge_id).await.ok();
        return Err(ApiError::unauthorized(
            "AUTH_CHALLENGE_EXPIRED",
            "Authentication challenge has expired.",
        ));
    }
    Ok(challenge)
}

pub(crate) async fn audit(state: &AppState, user_id: Option<Uuid>, action: &str, result: &str) {
    let _ = state
        .repo
        .append_audit(user_id, action, result, &current_request_id())
        .await;
}

/* ---------- POST /auth/login (§8.1) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/login",
    request_body = LoginRequest,
    responses(
        (status = 200, description = "Password accepted; 2FA challenge issued", body = Envelope<ChallengeResponse>),
        (status = 401, description = "Invalid credentials (account existence is not disclosed)", body = crate::errors::ErrorEnvelope),
        (status = 429, description = "Rate limited", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<LoginRequest>,
) -> Result<Json<Envelope<ChallengeResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid login request."))?;
    let email = input.email.trim().to_lowercase();
    let ip = crate::request_id::client_ip(&headers);
    if !login_rate_ok(&state, &email, &ip).await {
        audit(&state, None, "login", "rate_limited").await;
        return Err(ApiError::too_many_requests());
    }

    // アカウントの存在を推測できない共通エラー (§5.3)
    let invalid = ApiError::unauthorized("AUTH_INVALID_CREDENTIALS", "Authentication failed.");
    let user = state.repo.find_user_by_email(&email).await?;
    let user = match user {
        Some(u) if u.is_active => u,
        _ => {
            audit(&state, None, "login", "failure").await;
            return Err(invalid);
        }
    };
    if !security::verify_password(&input.password, &user.password_hash) {
        audit(&state, Some(user.id), "login", "failure").await;
        return Err(invalid);
    }

    let challenge = Challenge {
        id: Uuid::new_v4(),
        user_id: user.id,
        expires_at: challenge_expiry(),
    };
    state.repo.create_challenge(&challenge).await?;
    audit(&state, Some(user.id), "login", "password_ok").await;

    Ok(Json(Envelope::ok(ChallengeResponse {
        challenge_id: challenge.id.to_string(),
        requires_2fa: true,
        expires_in: CHALLENGE_TTL_SECONDS,
        enrollment_required: !user.totp_enabled,
    })))
}

/* ---------- POST /auth/2fa/verify (§8.2) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/2fa/verify",
    request_body = TotpVerifyRequest,
    responses(
        (status = 200, description = "TOTP accepted; tokens issued", body = Envelope<TokenResponse>),
        (status = 401, description = "Invalid code or challenge", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn verify_2fa(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<TotpVerifyRequest>,
) -> Result<Json<Envelope<TokenResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid 2FA request."))?;
    if !state
        .limiter
        .check(&format!("2fa:{}", input.challenge_id), 5, 60)
        .await
    {
        return Err(ApiError::too_many_requests());
    }
    let challenge = load_challenge(&state, &input.challenge_id).await?;
    let user = state
        .repo
        .find_user_by_id(challenge.user_id)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized(
                "AUTH_CHALLENGE_INVALID",
                "Authentication challenge is invalid.",
            )
        })?;
    let enc = user.totp_secret_enc.as_ref().ok_or_else(|| {
        ApiError::conflict(
            "TOTP_NOT_ENROLLED",
            "Two-factor authentication is not enrolled.",
        )
    })?;
    let secret = security::decrypt_secret(&state.settings.totp_encryption_key, enc)?;
    let totp = totp::build_totp(&secret, &user.email)?;
    if !totp::check_code(&totp, &input.code) {
        audit(&state, Some(user.id), "2fa_verify", "failure").await;
        return Err(ApiError::unauthorized(
            "AUTH_INVALID_CODE",
            "Authentication failed.",
        ));
    }
    state.repo.delete_challenge(challenge.id).await?;
    let tokens = issue_tokens(&state, &user, &headers, None).await?;
    audit(&state, Some(user.id), "2fa_verify", "success").await;
    Ok(Json(Envelope::ok(tokens)))
}

/* ---------- POST /auth/2fa/enroll (§4.4) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/2fa/enroll",
    request_body = EnrollRequest,
    responses(
        (status = 200, description = "otpauth URI issued", body = Envelope<EnrollResponse>),
        (status = 409, description = "Already enrolled", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn enroll_2fa(
    State(state): State<AppState>,
    Json(input): Json<EnrollRequest>,
) -> Result<Json<Envelope<EnrollResponse>>, ApiError> {
    let challenge = load_challenge(&state, &input.challenge_id).await?;
    let user = state
        .repo
        .find_user_by_id(challenge.user_id)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized(
                "AUTH_CHALLENGE_INVALID",
                "Authentication challenge is invalid.",
            )
        })?;
    if user.totp_enabled {
        return Err(ApiError::conflict(
            "TOTP_ALREADY_ENROLLED",
            "Two-factor authentication is already enrolled.",
        ));
    }
    let secret = security::totp_secret();
    let enc = security::encrypt_secret(&state.settings.totp_encryption_key, &secret)?;
    let expires = Utc::now() + Duration::minutes(PENDING_TOTP_MINUTES);
    state.repo.set_pending_totp(user.id, enc, expires).await?;
    let totp = totp::build_totp(&secret, &user.email)?;
    audit(&state, Some(user.id), "2fa_enroll", "started").await;
    Ok(Json(Envelope::ok(EnrollResponse {
        otpauth_uri: totp.get_url(),
        secret_base32: totp::secret_base32_of(&totp),
        expires_in: PENDING_TOTP_MINUTES * 60,
    })))
}

/* ---------- POST /auth/2fa/confirm (§4.4 登録確定) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/2fa/confirm",
    request_body = EnrollConfirmRequest,
    responses(
        (status = 200, description = "TOTP activated and tokens issued", body = Envelope<TokenResponse>),
        (status = 401, description = "Invalid code", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn confirm_2fa(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<EnrollConfirmRequest>,
) -> Result<Json<Envelope<TokenResponse>>, ApiError> {
    input.validate().map_err(|_| {
        ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid confirmation request.")
    })?;
    let challenge = load_challenge(&state, &input.challenge_id).await?;
    let user = state
        .repo
        .find_user_by_id(challenge.user_id)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized(
                "AUTH_CHALLENGE_INVALID",
                "Authentication challenge is invalid.",
            )
        })?;
    let enc = user.totp_pending_enc.as_ref().ok_or_else(|| {
        ApiError::conflict("TOTP_NOT_PENDING", "No pending two-factor enrollment.")
    })?;
    if user
        .totp_pending_expires
        .map(|e| e < Utc::now())
        .unwrap_or(true)
    {
        state.repo.clear_pending_totp(user.id).await?;
        return Err(ApiError::unauthorized(
            "TOTP_ENROLL_EXPIRED",
            "Enrollment has expired. Start again.",
        ));
    }
    let secret = security::decrypt_secret(&state.settings.totp_encryption_key, enc)?;
    let totp = totp::build_totp(&secret, &user.email)?;
    if !totp::check_code(&totp, &input.code) {
        audit(&state, Some(user.id), "2fa_confirm", "failure").await;
        return Err(ApiError::unauthorized(
            "AUTH_INVALID_CODE",
            "Authentication failed.",
        ));
    }
    state
        .repo
        .set_totp(user.id, true, Some(enc.clone()))
        .await?;
    state
        .repo
        .create_notification(&SecurityNotification {
            id: Uuid::new_v4(),
            user_id: user.id,
            kind: "totp_enabled".to_owned(),
            message: "認証アプリによる二要素認証が有効になりました。".to_owned(),
            read_at: None,
            created_at: Utc::now(),
        })
        .await?;

    state.repo.delete_challenge(challenge.id).await?;
    let mut updated = user.clone();
    updated.totp_enabled = true;
    let tokens = issue_tokens(&state, &updated, &headers, None).await?;
    audit(&state, Some(user.id), "2fa_confirm", "success").await;
    Ok(Json(Envelope::ok(tokens)))
}

/* ---------- POST /auth/refresh (§4.6 ローテーション) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/refresh",
    request_body = RefreshRequest,
    responses(
        (status = 200, description = "Rotated tokens issued", body = Envelope<TokenResponse>),
        (status = 401, description = "Invalid, expired or reused token", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn refresh(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<RefreshRequest>,
) -> Result<Json<Envelope<TokenResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid refresh request."))?;
    if !state
        .limiter
        .check(
            &format!("refresh:{}", security::sha256_hex(&input.refresh_token)),
            30,
            60,
        )
        .await
    {
        return Err(ApiError::too_many_requests());
    }
    let hash = security::sha256_hex(&input.refresh_token);
    let session = state
        .repo
        .find_session_by_hash(&hash)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized("AUTH_REFRESH_INVALID", "Refresh token is invalid.")
        })?;

    // 使用済みトークンの再利用 = 漏洩の疑い → 全セッション失効 (§4.6)
    if session.revoked_at.is_some() {
        state.repo.revoke_all_sessions(session.user_id).await?;
        audit(
            &state,
            Some(session.user_id),
            "refresh_reuse_detected",
            "revoked_all",
        )
        .await;
        return Err(ApiError::unauthorized(
            "AUTH_REFRESH_INVALID",
            "Refresh token is invalid.",
        ));
    }
    if session.expires_at < Utc::now() {
        return Err(ApiError::unauthorized(
            "AUTH_REFRESH_EXPIRED",
            "Refresh token has expired.",
        ));
    }
    let user = state
        .repo
        .find_user_by_id(session.user_id)
        .await?
        .filter(|u| u.is_active)
        .ok_or_else(|| {
            ApiError::unauthorized("AUTH_REFRESH_INVALID", "Refresh token is invalid.")
        })?;

    state.repo.revoke_session(session.id).await?;
    let tokens = issue_tokens(&state, &user, &headers, Some(&session)).await?;
    audit(&state, Some(user.id), "refresh", "success").await;
    Ok(Json(Envelope::ok(tokens)))
}

/* ---------- POST /auth/logout ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/logout",
    request_body = LogoutRequest,
    responses(
        (status = 200, description = "Session revoked", body = Envelope<RevokedResponse>),
        (status = 401, description = "Invalid token", body = crate::errors::ErrorEnvelope)
    ),
    tag = "auth"
)]
pub async fn logout(
    State(state): State<AppState>,
    Json(input): Json<LogoutRequest>,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid logout request."))?;
    let hash = security::sha256_hex(&input.refresh_token);
    if let Some(session) = state.repo.find_session_by_hash(&hash).await? {
        state.repo.revoke_session(session.id).await?;
        audit(&state, Some(session.user_id), "logout", "success").await;
    }
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}

/* ---------- POST /auth/logout-all (JWT必須) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/logout-all",
    responses(
        (status = 200, description = "All sessions revoked", body = Envelope<RevokedResponse>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn logout_all(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    let user = require_auth(&state, &headers).await?;
    state.repo.revoke_all_sessions(user.id).await?;
    audit(&state, Some(user.id), "logout_all", "success").await;
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}

/* ---------- GET /auth/sessions (JWT必須) ---------- */
#[utoipa::path(
    get, path = "/api/v1/auth/sessions",
    responses(
        (status = 200, description = "Active login sessions", body = Envelope<Vec<SessionResponse>>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn list_sessions(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<Vec<SessionResponse>>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let sessions = state
        .repo
        .list_active_sessions(auth.id)
        .await?
        .into_iter()
        .map(|session| SessionResponse {
            id: session.id.to_string(),
            device_name: session.device_name,
            created_at: session.created_at.to_rfc3339(),
            last_seen_at: session.last_seen_at.to_rfc3339(),
            expires_at: session.expires_at.to_rfc3339(),
            is_current: session.id == auth.session_id,
        })
        .collect();
    Ok(Json(Envelope::ok(sessions)))
}

/* ---------- GET /auth/me ---------- */
#[utoipa::path(
    get, path = "/api/v1/auth/me",
    responses(
        (status = 200, description = "Authenticated user", body = Envelope<MeResponse>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn me(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<MeResponse>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let user = state.repo.find_user_by_id(auth.id).await?.ok_or_else(|| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;
    Ok(Json(Envelope::ok(MeResponse {
        id: user.id.to_string(),
        email: user.email,
        role: user.role.as_str().to_owned(),
        permissions: user.permissions,
        totp_enabled: user.totp_enabled,
        is_active: user.is_active,
    })))
}

/* ---------- POST /auth/password (変更時は全セッション失効 §4.6) ---------- */
#[utoipa::path(
    post, path = "/api/v1/auth/password",
    request_body = PasswordChangeRequest,
    responses(
        (status = 200, description = "Password changed; all sessions revoked", body = Envelope<PasswordChangeResponse>),
        (status = 401, description = "Current password mismatch", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn change_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PasswordChangeRequest>,
) -> Result<Json<Envelope<PasswordChangeResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("New password must be 12-256 characters."))?;
    let auth = require_auth(&state, &headers).await?;
    if !state
        .limiter
        .check(&format!("password:{}", auth.id), 3, 60)
        .await
    {
        return Err(ApiError::too_many_requests());
    }
    let user = state.repo.find_user_by_id(auth.id).await?.ok_or_else(|| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;
    if !security::verify_password(&input.current_password, &user.password_hash) {
        audit(&state, Some(user.id), "password_change", "failure").await;
        return Err(ApiError::unauthorized(
            "AUTH_INVALID_CREDENTIALS",
            "Authentication failed.",
        ));
    }
    let hash = security::hash_password(&input.new_password)?;
    state.repo.update_password(user.id, &hash).await?;
    state.repo.revoke_all_sessions(user.id).await?;
    state
        .repo
        .create_notification(&SecurityNotification {
            id: Uuid::new_v4(),
            user_id: user.id,
            kind: "password_changed".to_owned(),
            message: "パスワードが変更され、既存のセッションはログアウトされました。".to_owned(),
            read_at: None,
            created_at: Utc::now(),
        })
        .await?;
    audit(&state, Some(user.id), "password_change", "success").await;
    Ok(Json(Envelope::ok(PasswordChangeResponse {
        changed: true,
        sessions_revoked: true,
    })))
}

/* ---------- ユーザー管理 ---------- */
#[derive(serde::Deserialize, utoipa::ToSchema, validator::Validate)]
pub struct CreateUserRequest {
    #[validate(email)]
    pub email: String,
    #[validate(length(min = 12, max = 256))]
    pub password: String,
    pub role: String,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub struct UpdateUserRequest {
    pub role: Option<String>,
    pub permissions: Option<Vec<Permission>>,
    pub is_active: Option<bool>,
}

#[utoipa::path(
    post, path = "/api/v1/auth/users",
    request_body = CreateUserRequest,
    responses(
        (status = 201, description = "User created", body = Envelope<MeResponse>),
        (status = 403, description = "manage_users permission required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "users"
)]
pub async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<CreateUserRequest>,
) -> Result<(axum::http::StatusCode, Json<Envelope<MeResponse>>), ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Invalid user input."))?;
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let role = Role::parse(&input.role).ok_or_else(|| ApiError::validation("Unknown role."))?;
    if state.repo.find_user_by_email(&input.email).await?.is_some() {
        return Err(ApiError::conflict("USER_EXISTS", "User already exists."));
    }
    let now = Utc::now();
    let user = UserRecord {
        id: Uuid::new_v4(),
        email: input.email.trim().to_lowercase(),
        password_hash: security::hash_password(&input.password)?,
        role,
        permissions: Vec::new(),
        is_active: true,
        totp_enabled: false,
        totp_secret_enc: None,
        totp_pending_enc: None,
        totp_pending_expires: None,
        created_at: now,
        updated_at: now,
    };
    if let Some(db) = state.repo.pool() {
        let mut tx = db.begin().await?;
        crate::repo::insert_user(&mut tx, &user).await?;
        crate::operations::log(
            &mut tx,
            auth.id,
            "user_create",
            &user.id.to_string(),
            serde_json::Value::Null,
            serde_json::json!({"role":user.role,"active":true}),
        )
        .await?;
        tx.commit().await?;
    } else {
        state.repo.create_user(&user).await?;
        audit(&state, Some(auth.id), "user_create", "success").await;
    }
    Ok((
        axum::http::StatusCode::CREATED,
        Json(Envelope::ok(MeResponse {
            id: user.id.to_string(),
            email: user.email,
            role: user.role.as_str().to_owned(),
            permissions: user.permissions,
            totp_enabled: false,
            is_active: true,
        })),
    ))
}

#[utoipa::path(
    get, path = "/api/v1/auth/users",
    responses(
        (status = 200, description = "Users visible to administrators", body = Envelope<Vec<MeResponse>>),
        (status = 403, description = "administrator required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "users"
)]
pub async fn list_users(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<Vec<MeResponse>>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    require_admin(&auth)?;
    let users = state
        .repo
        .list_users()
        .await?
        .into_iter()
        .map(|user| MeResponse {
            id: user.id.to_string(),
            email: user.email,
            role: user.role.as_str().to_owned(),
            permissions: user.permissions,
            totp_enabled: user.totp_enabled,
            is_active: user.is_active,
        })
        .collect();
    Ok(Json(Envelope::ok(users)))
}

#[utoipa::path(
    put, path = "/api/v1/auth/users/{id}",
    params(("id" = String, Path, description = "User ID")),
    request_body = UpdateUserRequest,
    responses(
        (status = 200, description = "User role, permissions or active state updated", body = Envelope<MeResponse>),
        (status = 403, description = "manage_users permission required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "users"
)]
pub async fn update_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(input): Json<UpdateUserRequest>,
) -> Result<Json<Envelope<MeResponse>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let user_id = Uuid::parse_str(&id)
        .map_err(|_| ApiError::not_found("USER_NOT_FOUND", "User not found."))?;
    if user_id == auth.id && input.is_active == Some(false) {
        return Err(ApiError::conflict(
            "USER_SELF_DISABLE",
            "You cannot disable your own account.",
        ));
    }
    if user_id == auth.id && (input.role.is_some() || input.permissions.is_some()) {
        return Err(ApiError::conflict(
            "USER_SELF_ROLE_CHANGE",
            "You cannot change your own role or permissions.",
        ));
    }
    let role = input
        .role
        .as_deref()
        .map(|role| Role::parse(role).ok_or_else(|| ApiError::validation("Unknown role.")))
        .transpose()?;
    let permissions = input.permissions.map(|items| {
        let mut permissions = Vec::new();
        for permission in items {
            if !permissions.contains(&permission) {
                permissions.push(permission);
            }
        }
        permissions
    });
    let user = if state.repo.pool().is_some() {
        crate::operations::apply(
            &state,
            &headers,
            user_id,
            crate::operations::Patch {
                role: input.role,
                active: input.is_active,
                manager: permissions.map(|v| v.contains(&Permission::ManageUsers)),
            },
            "user_update",
        )
        .await?;
        state
            .repo
            .find_user_by_id(user_id)
            .await?
            .ok_or_else(ApiError::internal)?
    } else {
        let user = state
            .repo
            .update_user(user_id, role, permissions, input.is_active)
            .await?
            .ok_or_else(|| ApiError::not_found("USER_NOT_FOUND", "User not found."))?;
        if input.is_active == Some(false) {
            state.repo.revoke_all_sessions(user_id).await?;
        }
        audit(&state, Some(auth.id), "user_update", "success").await;
        user
    };
    Ok(Json(Envelope::ok(MeResponse {
        id: user.id.to_string(),
        email: user.email,
        role: user.role.as_str().to_owned(),
        permissions: user.permissions,
        totp_enabled: user.totp_enabled,
        is_active: user.is_active,
    })))
}

/// 管理者によるアカウント停止 (§11.3)
#[utoipa::path(
    post, path = "/api/v1/auth/users/{id}/disable",
    params(("id" = String, Path, description = "User ID")),
    responses(
        (status = 200, description = "User disabled and sessions revoked", body = Envelope<DisabledResponse>),
        (status = 403, description = "manage_users permission required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "users"
)]
pub async fn disable_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> Result<Json<Envelope<DisabledResponse>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let user_id = Uuid::parse_str(&id)
        .map_err(|_| ApiError::not_found("USER_NOT_FOUND", "User not found."))?;
    if user_id == auth.id {
        return Err(ApiError::conflict(
            "USER_SELF_DISABLE",
            "You cannot disable your own account.",
        ));
    }
    if state.repo.pool().is_some() {
        crate::operations::apply(
            &state,
            &headers,
            user_id,
            crate::operations::Patch {
                role: None,
                active: Some(false),
                manager: None,
            },
            "user_disable",
        )
        .await?;
    } else {
        state
            .repo
            .find_user_by_id(user_id)
            .await?
            .ok_or_else(|| ApiError::not_found("USER_NOT_FOUND", "User not found."))?;
        state.repo.set_user_active(user_id, false).await?;
        state.repo.revoke_all_sessions(user_id).await?;
        audit(&state, Some(auth.id), "user_disable", "success").await;
    }
    Ok(Json(Envelope::ok(DisabledResponse { disabled: true })))
}
