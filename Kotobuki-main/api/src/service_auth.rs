use std::time::{SystemTime, UNIX_EPOCH};

use axum::{
    body::{to_bytes, Body},
    extract::State,
    http::Request,
    middleware::Next,
    response::{IntoResponse, Response},
};
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};

use crate::{errors::ApiError, AppState};

const MAX_BODY_BYTES: usize = 256 * 1024;
const MAX_CLOCK_SKEW_SECONDS: i64 = 300;
const NONCE_TTL_SECONDS: i64 = 600;

type HmacSha256 = Hmac<Sha256>;

pub(crate) async fn verify_service_signature(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Response {
    match verify_and_restore_request(state, request).await {
        Ok(request) => next.run(request).await,
        Err(error) => error.into_response(),
    }
}

async fn verify_and_restore_request(
    state: AppState,
    request: Request<Body>,
) -> Result<Request<Body>, ApiError> {
    let timestamp = header_text(&request, "x-kotobuki-timestamp")?
        .parse::<i64>()
        .map_err(|_| {
            ApiError::unauthorized("SERVICE_AUTH_INVALID", "Invalid service signature.")
        })?;
    let nonce = header_text(&request, "x-kotobuki-nonce")?.to_owned();
    let signature = header_text(&request, "x-kotobuki-signature")?.to_owned();

    if nonce.len() < 16 || nonce.len() > 128 {
        return Err(ApiError::unauthorized(
            "SERVICE_AUTH_INVALID",
            "Invalid service signature.",
        ));
    }

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| ApiError::internal())?
        .as_secs() as i64;
    if now.abs_diff(timestamp) > MAX_CLOCK_SKEW_SECONDS as u64 {
        return Err(ApiError::unauthorized(
            "SERVICE_AUTH_EXPIRED",
            "Service request has expired.",
        ));
    }

    let (parts, body) = request.into_parts();
    let body_bytes = to_bytes(body, MAX_BODY_BYTES)
        .await
        .map_err(|_| ApiError::bad_request("REQUEST_TOO_LARGE", "Request body is too large."))?;
    let body_hash = hex::encode(Sha256::digest(&body_bytes));
    let path = parts
        .uri
        .path_and_query()
        .map(|value| value.as_str())
        .unwrap_or(parts.uri.path());
    let canonical = format!(
        "{}\n{}\n{}\n{}\n{}",
        parts.method.as_str().to_ascii_uppercase(),
        path,
        timestamp,
        nonce,
        body_hash
    );

    let mut mac = HmacSha256::new_from_slice(state.settings.service_auth_secret.as_bytes())
        .map_err(|_| ApiError::internal())?;
    mac.update(canonical.as_bytes());
    let provided_signature = hex::decode(&signature).map_err(|_| {
        ApiError::unauthorized("SERVICE_AUTH_INVALID", "Invalid service signature.")
    })?;
    mac.verify_slice(&provided_signature).map_err(|_| {
        ApiError::unauthorized("SERVICE_AUTH_INVALID", "Invalid service signature.")
    })?;

    // Nonce永続化 (リプレイ防止 §5.2)。DB障害時は拒否 (fail-closed)。
    let expires_at = chrono::Utc::now() + chrono::Duration::seconds(NONCE_TTL_SECONDS);
    let inserted = state.repo.insert_nonce(&nonce, expires_at).await.map_err(|error| {
        tracing::error!(error = ?error, "service nonce persistence failed");
        ApiError::unavailable(
            "SERVICE_AUTH_UNAVAILABLE",
            "Service authentication is temporarily unavailable.",
        )
    })?;

    if !inserted {
        return Err(ApiError::unauthorized(
            "SERVICE_AUTH_REPLAYED",
            "Service request has already been used.",
        ));
    }

    let _ = state.repo.cleanup_nonces().await.map_err(|error| {
        tracing::warn!(error = ?error, "expired service nonces cleanup failed")
    });

    Ok(Request::from_parts(parts, Body::from(body_bytes)))
}

fn header_text<'a>(request: &'a Request<Body>, name: &'static str) -> Result<&'a str, ApiError> {
    request
        .headers()
        .get(name)
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| {
            ApiError::unauthorized(
                "SERVICE_AUTH_MISSING",
                "Service authentication is required.",
            )
        })
}
