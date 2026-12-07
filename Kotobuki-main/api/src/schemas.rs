//! API入出力型 (仕様書 §8 / schemas)
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::Validate;

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct LoginRequest {
    #[validate(email)]
    pub email: String,
    #[validate(length(min = 1, max = 256))]
    pub password: String,
}

#[derive(Serialize, ToSchema)]
pub struct ChallengeResponse {
    pub challenge_id: String,
    pub requires_2fa: bool,
    pub expires_in: i64,
    /// TOTP未登録の場合は登録フローへ (§4.4)
    pub enrollment_required: bool,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct TotpVerifyRequest {
    pub challenge_id: String,
    #[validate(length(equal = 6))]
    pub code: String,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct EnrollRequest {
    pub challenge_id: String,
}

#[derive(Serialize, ToSchema)]
pub struct EnrollResponse {
    /// otpauth:// URI (QRコード / 手動登録 §4.3)
    pub otpauth_uri: String,
    pub secret_base32: String,
    pub expires_in: i64,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct EnrollConfirmRequest {
    pub challenge_id: String,
    #[validate(length(equal = 6))]
    pub code: String,
}

#[derive(Serialize, ToSchema)]
pub struct EnrollConfirmResponse {
    #[serde(flatten)]
    pub tokens: TokenResponse,
    /// リカバリーコードは一度だけ表示 (§4.4-9)
    pub recovery_codes: Vec<String>,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RecoveryRequest {
    pub challenge_id: String,
    #[validate(length(min = 4, max = 32))]
    pub code: String,
}

#[derive(Serialize, ToSchema, Clone)]
pub struct TokenResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub token_type: String,
    pub expires_in: i64,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RefreshRequest {
    #[validate(length(min = 16, max = 256))]
    pub refresh_token: String,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct LogoutRequest {
    #[validate(length(min = 16, max = 256))]
    pub refresh_token: String,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct PasswordChangeRequest {
    #[validate(length(min = 1, max = 256))]
    pub current_password: String,
    #[validate(length(min = 12, max = 256))]
    pub new_password: String,
}

#[derive(Serialize, ToSchema)]
pub struct MeResponse {
    pub id: String,
    pub email: String,
    pub role: String,
    pub totp_enabled: bool,
    pub is_active: bool,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct PreviewRequest {
    #[validate(length(max = 300))]
    pub title: Option<String>,
    #[validate(length(min = 1, max = 100_000))]
    pub content: String,
}

#[derive(Serialize, ToSchema)]
pub struct PreviewResponse {
    pub html: String,
    pub sanitized: bool,
    pub sanitizer_version: String,
    pub reading_minutes: u32,
    pub excerpt: String,
    pub headings: Vec<PreviewHeading>,
}

#[derive(Serialize, ToSchema)]
pub struct PreviewHeading {
    pub level: u8,
    pub text: String,
}

/// 成功レスポンスの共通エンベロープ (§8)
#[derive(Serialize, ToSchema)]
pub struct Envelope<T: ToSchema> {
    pub success: bool,
    pub data: T,
}

impl<T: ToSchema> Envelope<T> {
    pub fn ok(data: T) -> Self {
        Self { success: true, data }
    }
}