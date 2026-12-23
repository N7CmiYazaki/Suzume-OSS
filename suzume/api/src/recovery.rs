use axum::{extract::State, http::HeaderMap, Json};
use chrono::{Duration, Utc};
use uuid::Uuid;
use validator::Validate;

use crate::{
    errors::{current_request_id, ApiError},
    jwt_auth::{require_auth, require_permission},
    models::{Permission, RecoveryRequest, RecoveryStatus, SecurityNotification},
    schemas::{
        Envelope, NotificationResponse, RecoveryApprovalInput, RecoveryApprovalResponse,
        RecoveryCompleteInput, RecoveryRejectionInput, RecoveryRequestInput,
        RecoveryRequestResponse, RecoverySubmittedResponse, RevokedResponse,
    },
    security, AppState,
};

const REQUEST_TTL_HOURS: i64 = 24;
const RECOVERY_TOKEN_MINUTES: i64 = 15;

fn recovery_token() -> String {
    security::random_token(48)
}

async fn audit(
    state: &AppState,
    actor_id: Option<Uuid>,
    target_user_id: Uuid,
    action: &str,
    result: &str,
    metadata: serde_json::Value,
) -> Result<(), ApiError> {
    state
        .repo
        .append_security_audit(
            actor_id,
            Some(target_user_id),
            action,
            result,
            &current_request_id(),
            metadata,
        )
        .await
}

async fn notify(
    state: &AppState,
    user_id: Uuid,
    kind: &str,
    message: &str,
) -> Result<(), ApiError> {
    state
        .repo
        .create_notification(&SecurityNotification {
            id: Uuid::new_v4(),
            user_id,
            kind: kind.to_owned(),
            message: message.to_owned(),
            read_at: None,
            created_at: Utc::now(),
        })
        .await
}

async fn response_from_request(
    state: &AppState,
    request: RecoveryRequest,
) -> Result<RecoveryRequestResponse, ApiError> {
    let email = state
        .repo
        .find_user_by_id(request.user_id)
        .await?
        .map(|user| user.email)
        .unwrap_or_else(|| "削除済みユーザー".to_owned());
    Ok(RecoveryRequestResponse {
        id: request.id.to_string(),
        user_id: request.user_id.to_string(),
        email,
        status: request.status.as_str().to_owned(),
        details: request.details,
        identity_method: request.identity_method,
        verification_notes: request.identity_notes,
        expires_at: request.expires_at.to_rfc3339(),
        verified_at: request.verified_at.map(|time| time.to_rfc3339()),
        completed_at: request.completed_at.map(|time| time.to_rfc3339()),
        created_at: request.created_at.to_rfc3339(),
    })
}

#[utoipa::path(
    post, path = "/api/v1/auth/recovery/requests",
    request_body = RecoveryRequestInput,
    responses(
        (status = 202, description = "Recovery request accepted without disclosing account existence", body = Envelope<RecoverySubmittedResponse>),
        (status = 422, description = "Invalid request", body = crate::errors::ErrorEnvelope)
    ),
    tag = "recovery"
)]
pub async fn request_recovery(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<RecoveryRequestInput>,
) -> Result<
    (
        axum::http::StatusCode,
        Json<Envelope<RecoverySubmittedResponse>>,
    ),
    ApiError,
> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Invalid recovery request."))?;
    let ip = crate::request_id::client_ip(&headers);
    if !state
        .limiter
        .check(&format!("recovery:ip:{ip}"), 5, 3600)
        .await
    {
        return Err(ApiError::too_many_requests());
    }
    let email = input.email.trim().to_lowercase();
    if let Some(user) = state
        .repo
        .find_user_by_email(&email)
        .await?
        .filter(|user| user.is_active)
    {
        let pending = state
            .repo
            .list_recovery_requests()
            .await?
            .into_iter()
            .any(|request| {
                request.user_id == user.id
                    && request.status == RecoveryStatus::PendingVerification
                    && request.expires_at >= Utc::now()
            });
        if !pending {
            let now = Utc::now();
            let request = RecoveryRequest {
                id: Uuid::new_v4(),
                user_id: user.id,
                status: RecoveryStatus::PendingVerification,
                details: input.details,
                identity_method: None,
                identity_notes: None,
                approved_by: None,
                recovery_token_hash: None,
                expires_at: now + Duration::hours(REQUEST_TTL_HOURS),
                verified_at: None,
                completed_at: None,
                created_at: now,
            };
            state.repo.create_recovery_request(&request).await?;
            notify(
                &state,
                user.id,
                "recovery_requested",
                "アカウント復旧の申請を受け付けました。心当たりがない場合は管理者へ連絡してください。",
            )
            .await?;
            audit(
                &state,
                None,
                user.id,
                "recovery_requested",
                "submitted",
                serde_json::json!({"recovery_request_id": request.id}),
            )
            .await?;
        }
    }
    Ok((
        axum::http::StatusCode::ACCEPTED,
        Json(Envelope::ok(RecoverySubmittedResponse { submitted: true })),
    ))
}

#[utoipa::path(
    get, path = "/api/v1/auth/recovery/requests",
    responses(
        (status = 200, description = "Recovery requests for administrator review", body = Envelope<Vec<RecoveryRequestResponse>>),
        (status = 403, description = "manage_users permission required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "recovery"
)]
pub async fn list_requests(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<Vec<RecoveryRequestResponse>>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let mut responses = Vec::new();
    for request in state.repo.list_recovery_requests().await? {
        responses.push(response_from_request(&state, request).await?);
    }
    Ok(Json(Envelope::ok(responses)))
}

#[utoipa::path(
    post, path = "/api/v1/auth/recovery/requests/{id}/approve",
    params(("id" = String, Path, description = "Recovery request ID")),
    request_body = RecoveryApprovalInput,
    responses(
        (status = 200, description = "Identity verified and one-time recovery token issued", body = Envelope<RecoveryApprovalResponse>),
        (status = 409, description = "Request is no longer pending", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "recovery"
)]
pub async fn approve_request(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(input): Json<RecoveryApprovalInput>,
) -> Result<Json<Envelope<RecoveryApprovalResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Identity verification details are required."))?;
    if !input.identity_verified {
        return Err(ApiError::validation(
            "Identity verification must be completed.",
        ));
    }
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let request_id = Uuid::parse_str(&id).map_err(|_| {
        ApiError::not_found("RECOVERY_REQUEST_NOT_FOUND", "Recovery request not found.")
    })?;
    let existing = state
        .repo
        .find_recovery_request(request_id)
        .await?
        .ok_or_else(|| {
            ApiError::not_found("RECOVERY_REQUEST_NOT_FOUND", "Recovery request not found.")
        })?;
    if existing.user_id == auth.id {
        return Err(ApiError::conflict(
            "RECOVERY_SELF_APPROVAL",
            "A different administrator must verify identity.",
        ));
    }
    if existing.expires_at < Utc::now() {
        return Err(ApiError::conflict(
            "RECOVERY_EXPIRED",
            "Recovery request has expired.",
        ));
    }
    let token = recovery_token();
    let request = state
        .repo
        .approve_recovery(
            request_id,
            auth.id,
            &input.identity_method,
            &input.verification_notes,
            &security::sha256_hex(&token),
            Utc::now() + Duration::minutes(RECOVERY_TOKEN_MINUTES),
        )
        .await?
        .ok_or_else(|| {
            ApiError::conflict(
                "RECOVERY_NOT_PENDING",
                "Recovery request is no longer pending.",
            )
        })?;
    notify(
        &state,
        request.user_id,
        "recovery_approved",
        "本人確認が完了し、アカウント復旧が承認されました。管理者から受領した手順で新しい認証情報を設定してください。",
    )
    .await?;
    audit(
        &state,
        Some(auth.id),
        request.user_id,
        "recovery_identity_verified",
        "approved",
        serde_json::json!({
            "recovery_request_id": request.id,
            "identity_method": input.identity_method
        }),
    )
    .await?;
    Ok(Json(Envelope::ok(RecoveryApprovalResponse {
        recovery_token: token,
        expires_in: RECOVERY_TOKEN_MINUTES * 60,
    })))
}

#[utoipa::path(
    post, path = "/api/v1/auth/recovery/requests/{id}/reject",
    params(("id" = String, Path, description = "Recovery request ID")),
    request_body = RecoveryRejectionInput,
    responses(
        (status = 200, description = "Recovery request rejected", body = Envelope<RevokedResponse>),
        (status = 409, description = "Request is no longer pending", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "recovery"
)]
pub async fn reject_request(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(input): Json<RecoveryRejectionInput>,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("A rejection reason is required."))?;
    let auth = require_auth(&state, &headers).await?;
    require_permission(&auth, Permission::ManageUsers)?;
    let request_id = Uuid::parse_str(&id).map_err(|_| {
        ApiError::not_found("RECOVERY_REQUEST_NOT_FOUND", "Recovery request not found.")
    })?;
    let request = state
        .repo
        .reject_recovery(request_id)
        .await?
        .ok_or_else(|| {
            ApiError::conflict(
                "RECOVERY_NOT_PENDING",
                "Recovery request is no longer pending.",
            )
        })?;
    notify(
        &state,
        request.user_id,
        "recovery_rejected",
        "アカウント復旧の申請を完了できませんでした。管理者へ再度ご連絡ください。",
    )
    .await?;
    audit(
        &state,
        Some(auth.id),
        request.user_id,
        "recovery_rejected",
        "rejected",
        serde_json::json!({
            "recovery_request_id": request.id,
            "reason": input.reason
        }),
    )
    .await?;
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}

#[utoipa::path(
    post, path = "/api/v1/auth/recovery/complete",
    request_body = RecoveryCompleteInput,
    responses(
        (status = 200, description = "Password replaced and all existing authenticators revoked", body = Envelope<RevokedResponse>),
        (status = 401, description = "Recovery token is invalid or expired", body = crate::errors::ErrorEnvelope)
    ),
    tag = "recovery"
)]
pub async fn complete_recovery(
    State(state): State<AppState>,
    Json(input): Json<RecoveryCompleteInput>,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Invalid recovery completion request."))?;
    let user_id = state
        .repo
        .complete_recovery(
            &security::sha256_hex(&input.recovery_token),
            &security::hash_password(&input.new_password)?,
        )
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized(
                "RECOVERY_TOKEN_INVALID",
                "Recovery token is invalid or expired.",
            )
        })?;
    notify(
        &state,
        user_id,
        "credentials_recovered",
        "認証情報が復旧されました。既存のセッション、TOTP、パスキーは無効化されています。",
    )
    .await?;
    audit(
        &state,
        None,
        user_id,
        "recovery_completed",
        "credentials_reset",
        serde_json::json!({
            "totp_revoked": true,
            "passkeys_revoked": true,
            "sessions_revoked": true
        }),
    )
    .await?;
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}

#[utoipa::path(
    get, path = "/api/v1/auth/notifications",
    responses(
        (status = 200, description = "Security notifications", body = Envelope<Vec<NotificationResponse>>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn list_notifications(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<Vec<NotificationResponse>>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let notifications = state
        .repo
        .list_notifications(auth.id, 50)
        .await?
        .into_iter()
        .map(|notification| NotificationResponse {
            id: notification.id.to_string(),
            kind: notification.kind,
            message: notification.message,
            read_at: notification.read_at.map(|time| time.to_rfc3339()),
            created_at: notification.created_at.to_rfc3339(),
        })
        .collect();
    Ok(Json(Envelope::ok(notifications)))
}

#[utoipa::path(
    post, path = "/api/v1/auth/notifications/{id}/read",
    params(("id" = String, Path, description = "Notification ID")),
    responses(
        (status = 200, description = "Notification marked as read", body = Envelope<RevokedResponse>),
        (status = 404, description = "Notification not found", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "auth"
)]
pub async fn mark_notification_read(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let notification_id = Uuid::parse_str(&id)
        .map_err(|_| ApiError::not_found("NOTIFICATION_NOT_FOUND", "Notification not found."))?;
    if !state
        .repo
        .mark_notification_read(auth.id, notification_id)
        .await?
    {
        return Err(ApiError::not_found(
            "NOTIFICATION_NOT_FOUND",
            "Notification not found.",
        ));
    }
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}
