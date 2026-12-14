use crate::{
    models::{Permission, Role, UserRecord},
    schemas::Envelope,
    security, ApiError, AppState,
};
use axum::{extract::State, Json};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use subtle::ConstantTimeEq;
use utoipa::ToSchema;
use uuid::Uuid;
use validator::Validate;

#[derive(Serialize, ToSchema)]
pub struct SetupStatus {
    required: bool,
    enabled: bool,
}

#[derive(Deserialize, Validate, ToSchema)]
pub struct SetupRequest {
    #[validate(email)]
    email: String,
    #[validate(length(min = 12, max = 256))]
    password: String,
    setup_key: String,
}

#[utoipa::path(get, path="/api/v1/auth/setup", responses((status=200, body=Envelope<SetupStatus>)))]
pub async fn status(
    State(state): State<AppState>,
) -> Result<Json<Envelope<SetupStatus>>, ApiError> {
    let required = !state.repo.has_users().await?;
    Ok(Json(Envelope::ok(SetupStatus {
        required,
        enabled: required && state.setup_key.is_some(),
    })))
}

#[utoipa::path(post, path="/api/v1/auth/setup", request_body=SetupRequest,
    responses((status=200, body=Envelope<SetupStatus>), (status=403, description="Setup disabled or invalid key"), (status=409, description="Already initialized")))]
pub async fn initialize(
    State(state): State<AppState>,
    Json(input): Json<SetupRequest>,
) -> Result<Json<Envelope<SetupStatus>>, ApiError> {
    if state.repo.has_users().await? {
        return Err(already_initialized());
    }
    let key = state.setup_key.as_ref().ok_or_else(ApiError::forbidden)?;
    if !state.limiter.check("setup", 10, 60).await {
        return Err(ApiError::too_many_requests());
    }
    if !bool::from(key.as_bytes().ct_eq(input.setup_key.as_bytes())) {
        return Err(ApiError::forbidden());
    }
    let user = first_admin(input.email, input.password).await?;
    state.repo.create_first_user(&user).await?;
    Ok(Json(Envelope::ok(SetupStatus {
        required: false,
        enabled: false,
    })))
}

pub(crate) fn already_initialized() -> ApiError {
    ApiError::conflict("ALREADY_INITIALIZED", "An account already exists.")
}

pub async fn first_admin(email: String, password: String) -> Result<UserRecord, ApiError> {
    let input = SetupRequest {
        email: email.trim().to_lowercase(),
        password,
        setup_key: String::new(),
    };
    input
        .validate()
        .map_err(|_| ApiError::validation("Invalid email or password."))?;
    let password_hash =
        tokio::task::spawn_blocking(move || security::hash_password(&input.password))
            .await
            .map_err(|_| ApiError::internal())??;
    let now = Utc::now();
    Ok(UserRecord {
        id: Uuid::new_v4(),
        email: input.email,
        password_hash,
        role: Role::Administrator,
        permissions: vec![Permission::ManageUsers],
        is_active: true,
        totp_enabled: false,
        totp_secret_enc: None,
        totp_pending_enc: None,
        totp_pending_expires: None,
        created_at: now,
        updated_at: now,
    })
}
