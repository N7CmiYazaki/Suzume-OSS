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
    pub permissions: Vec<crate::models::Permission>,
    pub totp_enabled: bool,
    pub is_active: bool,
}

#[derive(Serialize, ToSchema)]
pub struct RevokedResponse {
    pub revoked: bool,
}

#[derive(Serialize, ToSchema)]
pub struct PasswordChangeResponse {
    pub changed: bool,
    pub sessions_revoked: bool,
}

#[derive(Serialize, ToSchema)]
pub struct SessionResponse {
    pub id: String,
    pub device_name: String,
    pub created_at: String,
    pub last_seen_at: String,
    pub expires_at: String,
    pub is_current: bool,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct PasskeyRegistrationStartRequest {
    #[validate(length(min = 1, max = 100))]
    pub name: String,
}

#[derive(Serialize, ToSchema)]
pub struct PasskeyChallengeResponse {
    pub challenge_id: String,
    pub public_key: serde_json::Value,
    pub expires_in: i64,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct PasskeyRegistrationFinishRequest {
    pub challenge_id: String,
    #[validate(length(min = 1, max = 100))]
    pub name: String,
    pub credential: serde_json::Value,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct PasskeyAuthenticationStartRequest {
    #[validate(email)]
    pub email: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct PasskeyAuthenticationFinishRequest {
    pub challenge_id: String,
    pub credential: serde_json::Value,
}

#[derive(Serialize, ToSchema)]
pub struct PasskeyResponse {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub last_used_at: Option<String>,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RecoveryRequestInput {
    #[validate(email)]
    pub email: String,
    #[validate(length(min = 10, max = 1000))]
    pub details: String,
}

#[derive(Serialize, ToSchema)]
pub struct RecoverySubmittedResponse {
    pub submitted: bool,
}

#[derive(Serialize, ToSchema)]
pub struct RecoveryRequestResponse {
    pub id: String,
    pub user_id: String,
    pub email: String,
    pub status: String,
    pub details: String,
    pub identity_method: Option<String>,
    pub verification_notes: Option<String>,
    pub expires_at: String,
    pub verified_at: Option<String>,
    pub completed_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RecoveryApprovalInput {
    pub identity_verified: bool,
    #[validate(length(min = 3, max = 200))]
    pub identity_method: String,
    #[validate(length(min = 10, max = 2000))]
    pub verification_notes: String,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RecoveryRejectionInput {
    #[validate(length(min = 1, max = 2000))]
    pub reason: String,
}

#[derive(Serialize, ToSchema)]
pub struct RecoveryApprovalResponse {
    pub recovery_token: String,
    pub expires_in: i64,
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct RecoveryCompleteInput {
    #[validate(length(min = 32, max = 256))]
    pub recovery_token: String,
    #[validate(length(min = 12, max = 256))]
    pub new_password: String,
}

#[derive(Serialize, ToSchema)]
pub struct NotificationResponse {
    pub id: String,
    pub kind: String,
    pub message: String,
    pub read_at: Option<String>,
    pub created_at: String,
}

#[derive(Serialize, ToSchema)]
pub struct DisabledResponse {
    pub disabled: bool,
}

/// 成功レスポンスの共通エンベロープ (§8)
#[derive(Serialize, ToSchema)]
pub struct Envelope<T: ToSchema> {
    pub success: bool,
    pub data: T,
}

impl<T: ToSchema> Envelope<T> {
    pub fn ok(data: T) -> Self {
        Self {
            success: true,
            data,
        }
    }
}
