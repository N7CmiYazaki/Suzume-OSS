//! セキュリティ基盤 (仕様書 §4.2 / §4.3 / §6.5 / security)
use aes_gcm::aead::{Aead, KeyInit, OsRng};
use aes_gcm::{AeadCore, Aes256Gcm, Nonce};
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::{Algorithm, Argon2, Params, Version};
use rand::Rng;
use sha2::{Digest, Sha256};

use crate::errors::ApiError;

/// OWASP 推奨 (m=19MiB, t=2, p=1) の Argon2id (§4.2)
fn argon2() -> Argon2<'static> {
    let params = Params::new(19_456, 2, 1, None).expect("valid argon2 params");
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
}

pub fn hash_password(password: &str) -> Result<String, ApiError> {
    let salt = SaltString::generate(&mut OsRng);
    argon2()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|_| ApiError::internal())
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => argon2()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

/// AES-256-GCM。先頭1バイト=鍵バージョン (§4.3 鍵ローテーション対応)
const KEY_VERSION: u8 = 1;

pub fn encrypt_secret(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>, ApiError> {
    let cipher = Aes256Gcm::new(key.into());
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let ciphertext = cipher
        .encrypt(&nonce, plaintext)
        .map_err(|_| ApiError::internal())?;
    let mut out = Vec::with_capacity(1 + nonce.len() + ciphertext.len());
    out.push(KEY_VERSION);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_secret(key: &[u8; 32], data: &[u8]) -> Result<Vec<u8>, ApiError> {
    if data.len() < 1 + 12 + 16 || data[0] != KEY_VERSION {
        return Err(ApiError::unauthorized(
            "TOTP_SECRET_INVALID",
            "Encrypted secret is invalid.",
        ));
    }
    let cipher = Aes256Gcm::new(key.into());
    let nonce = Nonce::from_slice(&data[1..13]);
    cipher
        .decrypt(nonce, &data[13..])
        .map_err(|_| ApiError::unauthorized("TOTP_SECRET_INVALID", "Encrypted secret is invalid."))
}

/// リンク・画像URL検証 (§6.5): HTTPS基本 / javascript:・data: 禁止
pub fn is_safe_url(url: &str) -> bool {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("javascript:") || lower.starts_with("data:") || lower.starts_with("vbscript:") {
        return false;
    }
    lower.starts_with("https://") || lower.starts_with("mailto:") || lower.starts_with('/')
}

/// 不透明トークン生成 (更新トークン等 §4.6)
pub fn random_token(bytes: usize) -> String {
    const CHARSET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let mut rng = rand::thread_rng();
    (0..bytes)
        .map(|_| CHARSET[rng.gen_range(0..CHARSET.len())] as char)
        .collect()
}

/// リカバリーコード (XXXX-XXXX 形式, §4.5)
pub fn recovery_code() -> String {
    const CHARSET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    let pick = |rng: &mut rand::rngs::ThreadRng| {
        (0..4)
            .map(|_| CHARSET[rng.gen_range(0..CHARSET.len())] as char)
            .collect::<String>()
    };
    format!("{}-{}", pick(&mut rng), pick(&mut rng))
}

pub fn sha256_hex(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

/// TOTP秘密情報 (20バイト, RFC 4226)
pub fn totp_secret() -> Vec<u8> {
    let mut secret = vec![0u8; 20];
    rand::RngCore::fill_bytes(&mut OsRng, &mut secret);
    secret
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argon2id_roundtrip_and_rejection() {
        let hash = hash_password("correct horse battery staple").unwrap();
        assert!(hash.starts_with("$argon2id$"));
        assert!(verify_password("correct horse battery staple", &hash));
        assert!(!verify_password("wrong password", &hash));
        // ユーザーごとに異なるSalt
        let other = hash_password("correct horse battery staple").unwrap();
        assert_ne!(hash, other);
    }

    #[test]
    fn aes_gcm_roundtrip_with_key_version() {
        let key = [7u8; 32];
        let enc = encrypt_secret(&key, b"totp-secret").unwrap();
        assert_eq!(enc[0], 1);
        assert_eq!(decrypt_secret(&key, &enc).unwrap(), b"totp-secret");
        assert!(decrypt_secret(&[8u8; 32], &enc).is_err());
    }

    #[test]
    fn url_rules_reject_dangerous_schemes() {
        assert!(is_safe_url("https://example.com/a"));
        assert!(is_safe_url("/media/m-1/a.webp"));
        assert!(!is_safe_url("javascript:alert(1)"));
        assert!(!is_safe_url("data:text/html;base64,xx"));
        assert!(!is_safe_url("http://insecure.example.com"));
    }

    #[test]
    fn recovery_codes_are_unique_and_formatted() {
        let a = recovery_code();
        let b = recovery_code();
        assert_eq!(a.len(), 9);
        assert!(a.contains('-'));
        assert_ne!(a, b);
    }
}