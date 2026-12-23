//! 環境変数設定 (仕様書 §11.2 / §13.3 / config)
use crate::errors::ApiError;

#[derive(Clone)]
pub struct Settings {
    pub app_env: String,
    pub port: u16,
    pub jwt_signing_key: String,
    pub totp_encryption_key: [u8; 32],
    pub jwt_issuer: String,
    pub jwt_audience: String,
    pub jwt_access_ttl: i64,
    pub jwt_refresh_ttl: i64,
    pub rate_limit_enabled: bool,
}

fn parse_key32(value: &str, name: &str) -> Result<[u8; 32], ApiError> {
    let bytes = if value.len() == 64 && value.chars().all(|c| c.is_ascii_hexdigit()) {
        hex::decode(value).map_err(|_| ApiError::internal())?
    } else {
        value.as_bytes().to_vec()
    };
    if bytes.len() != 32 {
        tracing::error!(
            key = name,
            "encryption key must be 32 bytes (or 64 hex chars)"
        );
        return Err(ApiError::internal());
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

impl Settings {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        let jwt_signing_key =
            std::env::var("JWT_SIGNING_KEY").map_err(|_| "JWT_SIGNING_KEY must be configured")?;
        if jwt_signing_key.trim().len() < 32 {
            return Err("JWT_SIGNING_KEY must contain at least 32 characters".into());
        }
        let totp_key_raw = std::env::var("TOTP_ENCRYPTION_KEY")
            .map_err(|_| "TOTP_ENCRYPTION_KEY must be configured")?;
        let totp_encryption_key = parse_key32(&totp_key_raw, "TOTP_ENCRYPTION_KEY")
            .map_err(|_| "TOTP_ENCRYPTION_KEY must be 32 bytes (or 64 hex chars)")?;

        Ok(Self {
            app_env: std::env::var("APP_ENV").unwrap_or_else(|_| "development".into()),
            port: std::env::var("PORT")
                .unwrap_or_else(|_| "8080".into())
                .parse()?,
            jwt_signing_key,
            totp_encryption_key,
            jwt_issuer: std::env::var("JWT_ISSUER").unwrap_or_else(|_| "suzume-api".into()),
            jwt_audience: std::env::var("JWT_AUDIENCE").unwrap_or_else(|_| "suzume-console".into()),
            jwt_access_ttl: std::env::var("JWT_ACCESS_TTL")
                .unwrap_or_else(|_| "600".into())
                .parse()?,
            jwt_refresh_ttl: std::env::var("JWT_REFRESH_TTL")
                .unwrap_or_else(|_| "604800".into())
                .parse()?,
            rate_limit_enabled: std::env::var("RATE_LIMIT_ENABLED")
                .unwrap_or_else(|_| "true".into())
                != "false",
        })
    }

    pub fn is_production(&self) -> bool {
        self.app_env == "production"
    }

    pub fn webauthn_config(&self) -> (String, String) {
        (
            std::env::var("WEBAUTHN_RP_ID").unwrap_or_else(|_| "localhost".to_owned()),
            std::env::var("WEBAUTHN_RP_ORIGIN")
                .unwrap_or_else(|_| "http://localhost:5173".to_owned()),
        )
    }
}
