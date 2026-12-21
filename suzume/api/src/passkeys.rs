use axum::{extract::State, http::HeaderMap, Json};
use chrono::{Duration, Utc};
use uuid::Uuid;
use validator::Validate;
use webauthn_rs::prelude::{
    Passkey, PasskeyAuthentication, PasskeyRegistration, PublicKeyCredential,
    RegisterPublicKeyCredential, Url, Webauthn, WebauthnBuilder,
};

use crate::{
    auth::{audit, issue_tokens},
    errors::{current_request_id, ApiError},
    jwt_auth::require_auth,
    models::{PasskeyRecord, WebauthnChallenge},
    schemas::{
        Envelope, PasskeyAuthenticationFinishRequest, PasskeyAuthenticationStartRequest,
        PasskeyChallengeResponse, PasskeyRegistrationFinishRequest,
        PasskeyRegistrationStartRequest, PasskeyResponse, RevokedResponse, TokenResponse,
    },
    AppState,
};

const FLOW_REGISTER: &str = "passkey_registration";
const FLOW_AUTHENTICATE: &str = "passkey_authentication";
const CHALLENGE_SECONDS: i64 = 300;

fn webauthn(state: &AppState) -> Result<Webauthn, ApiError> {
    let (rp_id, rp_origin) = state.settings.webauthn_config();
    let origin = Url::parse(&rp_origin).map_err(|error| {
        tracing::error!(error = %error, "invalid WEBAUTHN_RP_ORIGIN");
        ApiError::internal()
    })?;
    WebauthnBuilder::new(&rp_id, &origin)
        .and_then(|builder| builder.rp_name("Suzume").build())
        .map_err(|error| {
            tracing::error!(error = %error, "invalid WebAuthn configuration");
            ApiError::internal()
        })
}

fn webauthn_error(error: impl std::fmt::Display) -> ApiError {
    tracing::warn!(error = %error, "WebAuthn verification failed");
    ApiError::unauthorized(
        "PASSKEY_VERIFICATION_FAILED",
        "Passkey verification failed.",
    )
}

async fn security_audit(
    state: &AppState,
    actor_id: Uuid,
    action: &str,
    metadata: serde_json::Value,
) -> Result<(), ApiError> {
    state
        .repo
        .append_security_audit(
            Some(actor_id),
            Some(actor_id),
            action,
            "success",
            &current_request_id(),
            metadata,
        )
        .await
}

fn passkey_response(passkey: PasskeyRecord) -> PasskeyResponse {
    PasskeyResponse {
        id: passkey.id.to_string(),
        name: passkey.name,
        created_at: passkey.created_at.to_rfc3339(),
        last_used_at: passkey.last_used_at.map(|time| time.to_rfc3339()),
    }
}

#[utoipa::path(
    get, path = "/api/v1/auth/passkeys",
    responses(
        (status = 200, description = "Registered passkeys", body = Envelope<Vec<PasskeyResponse>>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "passkeys"
)]
pub async fn list_passkeys(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<Json<Envelope<Vec<PasskeyResponse>>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let passkeys = state
        .repo
        .list_passkeys(auth.id)
        .await?
        .into_iter()
        .map(passkey_response)
        .collect();
    Ok(Json(Envelope::ok(passkeys)))
}

#[utoipa::path(
    post, path = "/api/v1/auth/passkeys/register/start",
    request_body = PasskeyRegistrationStartRequest,
    responses(
        (status = 200, description = "Passkey registration challenge", body = Envelope<PasskeyChallengeResponse>),
        (status = 401, description = "Authentication required", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "passkeys"
)]
pub async fn start_registration(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PasskeyRegistrationStartRequest>,
) -> Result<Json<Envelope<PasskeyChallengeResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Passkey name must be 1-100 characters."))?;
    let auth = require_auth(&state, &headers).await?;
    let user =
        state.repo.find_user_by_id(auth.id).await?.ok_or_else(|| {
            ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid.")
        })?;
    let records = state.repo.list_passkeys(user.id).await?;
    let passkeys = records
        .iter()
        .map(|record| {
            serde_json::from_value::<Passkey>(record.credential.clone())
                .map_err(|_| ApiError::internal())
        })
        .collect::<Result<Vec<_>, _>>()?;
    let exclude = Some(
        passkeys
            .iter()
            .map(|passkey| passkey.cred_id().clone())
            .collect(),
    );
    let (options, registration) = webauthn(&state)?
        .start_passkey_registration(user.id, &user.email, &user.email, exclude)
        .map_err(|_| ApiError::internal())?;
    let challenge_id = Uuid::new_v4();
    let now = Utc::now();
    state
        .repo
        .create_webauthn_challenge(&WebauthnChallenge {
            id: challenge_id,
            user_id: user.id,
            flow: FLOW_REGISTER.to_owned(),
            state: serde_json::to_value(registration).map_err(|_| ApiError::internal())?,
            expires_at: now + Duration::seconds(CHALLENGE_SECONDS),
            created_at: now,
        })
        .await?;
    audit(
        &state,
        Some(user.id),
        "passkey_registration",
        "challenge_issued",
    )
    .await;
    Ok(Json(Envelope::ok(PasskeyChallengeResponse {
        challenge_id: challenge_id.to_string(),
        public_key: serde_json::to_value(options.public_key).map_err(|_| ApiError::internal())?,
        expires_in: CHALLENGE_SECONDS,
    })))
}

#[utoipa::path(
    post, path = "/api/v1/auth/passkeys/register/finish",
    request_body = PasskeyRegistrationFinishRequest,
    responses(
        (status = 201, description = "Passkey registered", body = Envelope<PasskeyResponse>),
        (status = 401, description = "Invalid WebAuthn response", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "passkeys"
)]
pub async fn finish_registration(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PasskeyRegistrationFinishRequest>,
) -> Result<(axum::http::StatusCode, Json<Envelope<PasskeyResponse>>), ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::validation("Invalid passkey registration request."))?;
    let auth = require_auth(&state, &headers).await?;
    let challenge_id = Uuid::parse_str(&input.challenge_id).map_err(|_| {
        ApiError::unauthorized("PASSKEY_CHALLENGE_INVALID", "Passkey challenge is invalid.")
    })?;
    let challenge = state
        .repo
        .take_webauthn_challenge(challenge_id, FLOW_REGISTER)
        .await?
        .filter(|challenge| challenge.user_id == auth.id)
        .ok_or_else(|| {
            ApiError::unauthorized("PASSKEY_CHALLENGE_INVALID", "Passkey challenge is invalid.")
        })?;
    let registration = serde_json::from_value::<PasskeyRegistration>(challenge.state)
        .map_err(|_| ApiError::internal())?;
    let credential = serde_json::from_value::<RegisterPublicKeyCredential>(input.credential)
        .map_err(|_| {
            ApiError::bad_request("PASSKEY_RESPONSE_INVALID", "Passkey response is invalid.")
        })?;
    let passkey = webauthn(&state)?
        .finish_passkey_registration(&credential, &registration)
        .map_err(webauthn_error)?;
    let credential_json = serde_json::to_value(&passkey).map_err(|_| ApiError::internal())?;
    let now = Utc::now();
    let record = PasskeyRecord {
        id: Uuid::new_v4(),
        user_id: auth.id,
        name: input.name.trim().to_owned(),
        credential_id: passkey.cred_id().as_ref().to_vec(),
        credential: credential_json,
        created_at: now,
        last_used_at: None,
    };
    state.repo.create_passkey(&record).await?;
    state
        .repo
        .create_notification(&crate::models::SecurityNotification {
            id: Uuid::new_v4(),
            user_id: auth.id,
            kind: "passkey_registered".to_owned(),
            message: format!("パスキー「{}」が登録されました。", record.name),
            read_at: None,
            created_at: now,
        })
        .await?;
    security_audit(
        &state,
        auth.id,
        "passkey_registered",
        serde_json::json!({"passkey_id": record.id, "name": record.name}),
    )
    .await?;
    Ok((
        axum::http::StatusCode::CREATED,
        Json(Envelope::ok(passkey_response(record))),
    ))
}

#[utoipa::path(
    delete, path = "/api/v1/auth/passkeys/{id}",
    params(("id" = String, Path, description = "Passkey ID")),
    responses(
        (status = 200, description = "Passkey deleted", body = Envelope<RevokedResponse>),
        (status = 404, description = "Passkey not found", body = crate::errors::ErrorEnvelope)
    ),
    security(("bearer" = [])),
    tag = "passkeys"
)]
pub async fn delete_passkey(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> Result<Json<Envelope<RevokedResponse>>, ApiError> {
    let auth = require_auth(&state, &headers).await?;
    let passkey_id = Uuid::parse_str(&id)
        .map_err(|_| ApiError::not_found("PASSKEY_NOT_FOUND", "Passkey not found."))?;
    let name = state
        .repo
        .delete_passkey(auth.id, passkey_id)
        .await?
        .ok_or_else(|| ApiError::not_found("PASSKEY_NOT_FOUND", "Passkey not found."))?;
    state
        .repo
        .create_notification(&crate::models::SecurityNotification {
            id: Uuid::new_v4(),
            user_id: auth.id,
            kind: "passkey_removed".to_owned(),
            message: format!("パスキー「{name}」が削除されました。"),
            read_at: None,
            created_at: Utc::now(),
        })
        .await?;
    security_audit(
        &state,
        auth.id,
        "passkey_removed",
        serde_json::json!({"passkey_id": passkey_id, "name": name}),
    )
    .await?;
    Ok(Json(Envelope::ok(RevokedResponse { revoked: true })))
}

#[utoipa::path(
    post, path = "/api/v1/auth/passkeys/authenticate/start",
    request_body = PasskeyAuthenticationStartRequest,
    responses(
        (status = 200, description = "Passkey authentication challenge", body = Envelope<PasskeyChallengeResponse>),
        (status = 401, description = "No passkey is available", body = crate::errors::ErrorEnvelope)
    ),
    tag = "passkeys"
)]
pub async fn start_authentication(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PasskeyAuthenticationStartRequest>,
) -> Result<Json<Envelope<PasskeyChallengeResponse>>, ApiError> {
    input
        .validate()
        .map_err(|_| ApiError::bad_request("AUTH_INVALID_INPUT", "Invalid email address."))?;
    let ip = crate::request_id::client_ip(&headers);
    if !state
        .limiter
        .check(&format!("passkey:ip:{ip}"), 20, 60)
        .await
    {
        return Err(ApiError::too_many_requests());
    }
    let email = input.email.trim().to_lowercase();
    let user = state
        .repo
        .find_user_by_email(&email)
        .await?
        .filter(|user| user.is_active)
        .ok_or_else(|| {
            ApiError::unauthorized(
                "PASSKEY_UNAVAILABLE",
                "Passkey authentication is unavailable.",
            )
        })?;
    let records = state.repo.list_passkeys(user.id).await?;
    let passkeys = records
        .iter()
        .map(|record| {
            serde_json::from_value::<Passkey>(record.credential.clone())
                .map_err(|_| ApiError::internal())
        })
        .collect::<Result<Vec<_>, _>>()?;
    if passkeys.is_empty() {
        return Err(ApiError::unauthorized(
            "PASSKEY_UNAVAILABLE",
            "Passkey authentication is unavailable.",
        ));
    }
    let (options, authentication) = webauthn(&state)?
        .start_passkey_authentication(&passkeys)
        .map_err(|_| ApiError::internal())?;
    let challenge_id = Uuid::new_v4();
    let now = Utc::now();
    state
        .repo
        .create_webauthn_challenge(&WebauthnChallenge {
            id: challenge_id,
            user_id: user.id,
            flow: FLOW_AUTHENTICATE.to_owned(),
            state: serde_json::to_value(authentication).map_err(|_| ApiError::internal())?,
            expires_at: now + Duration::seconds(CHALLENGE_SECONDS),
            created_at: now,
        })
        .await?;
    audit(&state, Some(user.id), "passkey_login", "challenge_issued").await;
    Ok(Json(Envelope::ok(PasskeyChallengeResponse {
        challenge_id: challenge_id.to_string(),
        public_key: serde_json::to_value(options.public_key).map_err(|_| ApiError::internal())?,
        expires_in: CHALLENGE_SECONDS,
    })))
}

#[utoipa::path(
    post, path = "/api/v1/auth/passkeys/authenticate/finish",
    request_body = PasskeyAuthenticationFinishRequest,
    responses(
        (status = 200, description = "Passkey accepted; tokens issued", body = Envelope<TokenResponse>),
        (status = 401, description = "Invalid passkey response", body = crate::errors::ErrorEnvelope)
    ),
    tag = "passkeys"
)]
pub async fn finish_authentication(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<PasskeyAuthenticationFinishRequest>,
) -> Result<Json<Envelope<TokenResponse>>, ApiError> {
    let challenge_id = Uuid::parse_str(&input.challenge_id).map_err(|_| {
        ApiError::unauthorized("PASSKEY_CHALLENGE_INVALID", "Passkey challenge is invalid.")
    })?;
    let challenge = state
        .repo
        .take_webauthn_challenge(challenge_id, FLOW_AUTHENTICATE)
        .await?
        .ok_or_else(|| {
            ApiError::unauthorized("PASSKEY_CHALLENGE_INVALID", "Passkey challenge is invalid.")
        })?;
    let user = state
        .repo
        .find_user_by_id(challenge.user_id)
        .await?
        .filter(|user| user.is_active)
        .ok_or_else(|| {
            ApiError::unauthorized(
                "PASSKEY_VERIFICATION_FAILED",
                "Passkey verification failed.",
            )
        })?;
    let authentication = serde_json::from_value::<PasskeyAuthentication>(challenge.state)
        .map_err(|_| ApiError::internal())?;
    let credential =
        serde_json::from_value::<PublicKeyCredential>(input.credential).map_err(|_| {
            ApiError::bad_request("PASSKEY_RESPONSE_INVALID", "Passkey response is invalid.")
        })?;
    let result = webauthn(&state)?
        .finish_passkey_authentication(&credential, &authentication)
        .map_err(webauthn_error)?;
    if !result.user_verified() {
        return Err(ApiError::unauthorized(
            "PASSKEY_VERIFICATION_FAILED",
            "Passkey verification failed.",
        ));
    }
    let records = state.repo.list_passkeys(user.id).await?;
    let mut matched = false;
    for record in records {
        let mut passkey = serde_json::from_value::<Passkey>(record.credential)
            .map_err(|_| ApiError::internal())?;
        if passkey.cred_id().as_ref() == result.cred_id().as_slice() {
            if result.needs_update() {
                passkey.update_credential(&result);
            }
            state
                .repo
                .update_passkey_credential(
                    record.id,
                    serde_json::to_value(passkey).map_err(|_| ApiError::internal())?,
                )
                .await?;
            matched = true;
            break;
        }
    }
    if !matched {
        return Err(ApiError::unauthorized(
            "PASSKEY_VERIFICATION_FAILED",
            "Passkey verification failed.",
        ));
    }
    let tokens = issue_tokens(&state, &user, &headers, None).await?;
    audit(&state, Some(user.id), "passkey_login", "success").await;
    Ok(Json(Envelope::ok(tokens)))
}
