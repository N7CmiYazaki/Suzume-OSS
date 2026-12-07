//! JWT 発行・検証 (仕様書 §4.6 / services/token_service)
use chrono::Utc;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    config::Settings,
    errors::ApiError,
    models::{Role, UserRecord},
};

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    pub iss: String,
    pub aud: String,
    pub iat: i64,
    pub exp: i64,
    pub jti: String,
    pub role: String,
    /// セッションID (失効確認用)
    pub sid: String,
}

pub fn issue_access_token(
    settings: &Settings,
    user: &UserRecord,
    session_id: Uuid,
) -> Result<String, ApiError> {
    let now = Utc::now().timestamp();
    let claims = Claims {
        sub: user.id.to_string(),
        iss: settings.jwt_issuer.clone(),
        aud: settings.jwt_audience.clone(),
        iat: now,
        exp: now + settings.jwt_access_ttl,
        jti: Uuid::new_v4().to_string(),
        role: user.role.as_str().to_owned(),
        sid: session_id.to_string(),
    };
    encode(
        &Header::new(Algorithm::HS256),
        &claims,
        &EncodingKey::from_secret(settings.jwt_signing_key.as_bytes()),
    )
    .map_err(|_| ApiError::internal())
}

pub fn verify_access_token(settings: &Settings, token: &str) -> Result<Claims, ApiError> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.set_audience(&[settings.jwt_audience.clone()]);
    validation.set_required_spec_claims(&["exp", "sub", "aud", "iss"]);
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(settings.jwt_signing_key.as_bytes()),
        &validation,
    )
    .map_err(|_| {
        ApiError::unauthorized("AUTH_TOKEN_INVALID", "Access token is invalid or expired.")
    })?;
    if data.claims.iss != settings.jwt_issuer {
        return Err(ApiError::unauthorized(
            "AUTH_TOKEN_INVALID",
            "Access token is invalid or expired.",
        ));
    }
    Ok(data.claims)
}

pub fn role_of(claims: &Claims) -> Role {
    Role::parse(&claims.role).unwrap_or(Role::Viewer)
}
