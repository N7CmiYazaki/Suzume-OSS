//! TOTP (RFC 6238, 仕様書 §4.3 / services/totp_service)
use totp_rs::{Algorithm, TOTP};

use crate::errors::ApiError;

const ISSUER: &str = "MIRAI JOURNAL";

/// 6桁 / 30秒 / SHA-1 / 前後1ステップ許容
pub fn build_totp(secret: &[u8], account: &str) -> Result<TOTP, ApiError> {
    TOTP::new(
        Algorithm::SHA1,
        6,
        1,
        30,
        secret.to_vec(),
        Some(ISSUER.to_owned()),
        account.to_owned(),
    )
    .map_err(|_| ApiError::internal())
}

pub fn check_code(totp: &TOTP, code: &str) -> bool {
    totp.check_current(code).unwrap_or(false)
}

/// otpauth URI から base32 シークレットを抽出 (手動登録用)
pub fn secret_base32_of(totp: &TOTP) -> String {
    let url = totp.get_url();
    url.split("secret=")
        .nth(1)
        .and_then(|rest| rest.split('&').next())
        .unwrap_or_default()
        .to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn totp_accepts_current_code_and_rejects_wrong() {
        let secret = crate::security::totp_secret();
        let totp = build_totp(&secret, "admin@example.com").unwrap();
        let code = totp.generate_current().unwrap();
        assert!(check_code(&totp, &code));
        assert!(!check_code(&totp, "000000") || code == "000000");
        assert!(!check_code(&totp, "abcdef"));
        let url = totp.get_url();
        assert!(url.starts_with("otpauth://totp/"));
        assert!(!secret_base32_of(&totp).is_empty());
    }
}