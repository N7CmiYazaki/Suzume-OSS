//! 統合テスト (仕様書 §15)
//! 認証フロー / TOTP / リカバリー / セッションローテーション / サニタイズ / サービス間認証
use std::sync::Arc;

use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
};
use hmac::{Hmac, Mac};
use kotobuki_api::{app, AppState, MemoryRepo, Settings};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tower::ServiceExt;

fn settings() -> Settings {
    Settings {
        app_env: "test".into(),
        port: 8080,
        service_auth_secret: "integration-test-service-secret-32chars!".into(),
        jwt_signing_key: "integration-test-jwt-signing-key-32chars!".into(),
        totp_encryption_key: [7u8; 32],
        jwt_issuer: "kotobuki-api".into(),
        jwt_audience: "kotobuki-console".into(),
        jwt_access_ttl: 600,
        jwt_refresh_ttl: 604800,
        rate_limit_enabled: true,
    }
}

async fn state_with_user(email: &str, role: kotobuki_api::models::Role) -> AppState {
    let repo = MemoryRepo::new();
    kotobuki_api::repo::seed_dev_user(&repo, email, "test-password-123", role)
        .await
        .unwrap();
    AppState::new(settings(), Arc::new(repo))
}

/// Workers BFF と同じ HMAC 署名 (§5.2)
fn sign(secret: &str, method: &str, path: &str, body: &[u8]) -> [(String, String); 3] {
    let timestamp = chrono::Utc::now().timestamp().to_string();
    let nonce = uuid::Uuid::new_v4().simple().to_string();
    let body_hash = hex::encode(Sha256::digest(body));
    let canonical = format!("{}\n{}\n{}\n{}\n{}", method, path, timestamp, nonce, body_hash);
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
    mac.update(canonical.as_bytes());
    let signature = hex::encode(mac.finalize().into_bytes());
    [
        ("x-kotobuki-timestamp".into(), timestamp),
        ("x-kotobuki-nonce".into(), nonce),
        ("x-kotobuki-signature".into(), signature),
    ]
}

async fn call(state: &AppState, method: &str, path: &str, body: Option<Value>, bearer: Option<&str>) -> (StatusCode, Value) {
    let body_bytes = body.map(|v| serde_json::to_vec(&v).unwrap()).unwrap_or_default();
    let mut builder = Request::builder().method(method).uri(path);
    for (k, v) in sign(&state.settings.service_auth_secret, method, path, &body_bytes) {
        builder = builder.header(k, v);
    }
    if let Some(token) = bearer {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    if !body_bytes.is_empty() {
        builder = builder.header("content-type", "application/json");
    }
    let response = app(state.clone())
        .oneshot(builder.body(Body::from(body_bytes)).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 2_000_000).await.unwrap();
    let json = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };
    (status, json)
}

fn base32_decode(input: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut bits = 0u32;
    let mut acc = 0u32;
    let mut out = Vec::new();
    for c in input.chars().filter(|c| *c != '=') {
        let v = ALPHABET.iter().position(|a| *a == c.to_ascii_uppercase() as u8).unwrap() as u32;
        acc = (acc << 5) | v;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xFF) as u8);
        }
    }
    out
}

fn totp_code(secret_base32: &str, email: &str) -> String {
    let totp = totp_rs::TOTP::new(
        totp_rs::Algorithm::SHA1, 6, 1, 30,
        base32_decode(secret_base32),
        Some("MIRAI JOURNAL".into()), email.to_owned(),
    ).unwrap();
    totp.generate_current().unwrap()
}

/// ログイン → (challenge_id, enrollment_required)
async fn login(state: &AppState, email: &str, password: &str) -> (StatusCode, Value) {
    call(state, "POST", "/api/v1/auth/login", Some(json!({"email": email, "password": password})), None).await
}

/// フル認証: ログイン → TOTP登録 → 確定 → tokens
async fn full_enroll(state: &AppState, email: &str) -> (Value, Vec<String>) {
    let (status, challenge) = login(state, email, "test-password-123").await;
    assert_eq!(status, StatusCode::OK, "{challenge}");
    let cid = challenge["data"]["challenge_id"].as_str().unwrap();
    let (status, enroll) = call(state, "POST", "/api/v1/auth/2fa/enroll", Some(json!({"challenge_id": cid})), None).await;
    assert_eq!(status, StatusCode::OK, "{enroll}");
    let secret = enroll["data"]["secret_base32"].as_str().unwrap();
    let code = totp_code(secret, email);
    let (status, confirm) = call(state, "POST", "/api/v1/auth/2fa/confirm", Some(json!({"challenge_id": cid, "code": code})), None).await;
    assert_eq!(status, StatusCode::OK, "{confirm}");
    let tokens = confirm["data"]["tokens"].clone();
    let codes = confirm["data"]["recovery_codes"].as_array().unwrap().iter().map(|v| v.as_str().unwrap().to_owned()).collect();
    (tokens, codes)
}

/* ---------- §15.1 認証テスト ---------- */

#[tokio::test]
async fn wrong_password_is_rejected_without_disclosing_account() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (status, body) = login(&state, "admin@example.com", "wrong-password").await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "AUTH_INVALID_CREDENTIALS");
    // 存在しないアカウントも同一エラー
    let (status2, body2) = login(&state, "nobody@example.com", "wrong-password").await;
    assert_eq!(status2, StatusCode::UNAUTHORIZED);
    assert_eq!(body2["error"]["code"], "AUTH_INVALID_CREDENTIALS");
    assert_eq!(body["error"]["message"], body2["error"]["message"]);
}

#[tokio::test]
async fn password_only_login_never_issues_jwt() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (status, body) = login(&state, "admin@example.com", "test-password-123").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"]["requires_2fa"], true);
    assert!(body["data"]["challenge_id"].is_string());
    assert!(body["data"].get("access_token").is_none());
}

#[tokio::test]
async fn totp_enroll_verify_and_me() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (tokens, codes) = full_enroll(&state, "admin@example.com").await;
    assert_eq!(codes.len(), 8);
    let access = tokens["access_token"].as_str().unwrap();
    let (status, me) = call(&state, "GET", "/api/v1/auth/me", None, Some(access)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(me["data"]["role"], "super_admin");
    assert_eq!(me["data"]["totp_enabled"], true);

    // 2回目のログインは TOTP 検証で完了
    let (_, challenge) = login(&state, "admin@example.com", "test-password-123").await;
    assert_eq!(challenge["data"]["enrollment_required"], false);
}

#[tokio::test]
async fn invalid_totp_is_rejected() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    full_enroll(&state, "admin@example.com").await;
    let (_, challenge) = login(&state, "admin@example.com", "test-password-123").await;
    let cid = challenge["data"]["challenge_id"].as_str().unwrap();
    let (status, body) = call(&state, "POST", "/api/v1/auth/2fa/verify", Some(json!({"challenge_id": cid, "code": "000000"})), None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "AUTH_INVALID_CODE");
}

#[tokio::test]
async fn recovery_code_works_once() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (_, codes) = full_enroll(&state, "admin@example.com").await;
    let code = &codes[0];

    let (_, challenge) = login(&state, "admin@example.com", "test-password-123").await;
    let cid = challenge["data"]["challenge_id"].as_str().unwrap();
    let (status, body) = call(&state, "POST", "/api/v1/auth/2fa/recovery", Some(json!({"challenge_id": cid, "code": code})), None).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert!(body["data"]["access_token"].is_string());

    // 使用済みコードの再利用は拒否
    let (_, challenge2) = login(&state, "admin@example.com", "test-password-123").await;
    let cid2 = challenge2["data"]["challenge_id"].as_str().unwrap();
    let (status2, _) = call(&state, "POST", "/api/v1/auth/2fa/recovery", Some(json!({"challenge_id": cid2, "code": code})), None).await;
    assert_eq!(status2, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn refresh_rotates_and_reuse_revokes_all_sessions() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (tokens, _) = full_enroll(&state, "admin@example.com").await;
    let refresh1 = tokens["refresh_token"].as_str().unwrap().to_owned();
    let access1 = tokens["access_token"].as_str().unwrap().to_owned();

    let (status, rotated) = call(&state, "POST", "/api/v1/auth/refresh", Some(json!({"refresh_token": refresh1})), None).await;
    assert_eq!(status, StatusCode::OK);
    let refresh2 = rotated["data"]["refresh_token"].as_str().unwrap();
    assert_ne!(refresh1, refresh2);

    // 旧トークン再利用 → 全セッション失効
    let (status2, body2) = call(&state, "POST", "/api/v1/auth/refresh", Some(json!({"refresh_token": refresh1})), None).await;
    assert_eq!(status2, StatusCode::UNAUTHORIZED);
    assert_eq!(body2["error"]["code"], "AUTH_REFRESH_INVALID");

    // 失効後は新トークンも無効、旧JWTもセッション失効で拒否
    let (status3, _) = call(&state, "POST", "/api/v1/auth/refresh", Some(json!({"refresh_token": refresh2})), None).await;
    assert_eq!(status3, StatusCode::UNAUTHORIZED);
    let (status4, body4) = call(&state, "GET", "/api/v1/auth/me", None, Some(&access1)).await;
    assert_eq!(status4, StatusCode::UNAUTHORIZED);
    assert_eq!(body4["error"]["code"], "AUTH_SESSION_REVOKED");
}

#[tokio::test]
async fn logout_revokes_session() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (tokens, _) = full_enroll(&state, "admin@example.com").await;
    let access = tokens["access_token"].as_str().unwrap().to_owned();
    let refresh = tokens["refresh_token"].as_str().unwrap();

    let (status, _) = call(&state, "POST", "/api/v1/auth/logout", Some(json!({"refresh_token": refresh})), None).await;
    assert_eq!(status, StatusCode::OK);
    let (status2, _) = call(&state, "GET", "/api/v1/auth/me", None, Some(&access)).await;
    assert_eq!(status2, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn login_rate_limit_per_account() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    for _ in 0..5 {
        let (status, _) = login(&state, "admin@example.com", "wrong").await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
    }
    let (status, body) = login(&state, "admin@example.com", "wrong").await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(body["error"]["code"], "RATE_LIMITED");
}

/* ---------- §15.3 API・権限テスト ---------- */

#[tokio::test]
async fn editor_cannot_create_users() {
    let state = state_with_user("editor@example.com", kotobuki_api::models::Role::Editor).await;
    let (tokens, _) = full_enroll(&state, "editor@example.com").await;
    let access = tokens["access_token"].as_str().unwrap();
    let (status, body) = call(&state, "POST", "/api/v1/auth/users",
        Some(json!({"email": "new@example.com", "password": "another-password-123", "role": "viewer"})),
        Some(access)).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert_eq!(body["error"]["code"], "AUTH_FORBIDDEN");
}

#[tokio::test]
async fn unauthenticated_me_is_rejected() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (status, _) = call(&state, "GET", "/api/v1/auth/me", None, None).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn invalid_service_signature_and_replay_are_rejected() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let body = serde_json::to_vec(&json!({"content": "# hi"})).unwrap();

    // 改ざん署名
    let mut headers = sign(&state.settings.service_auth_secret, "POST", "/api/v1/content/render", &body);
    headers[2].1 = "deadbeef".repeat(8);
    let mut builder = Request::builder().method("POST").uri("/api/v1/content/render").header("content-type", "application/json");
    for (k, v) in &headers { builder = builder.header(k, v); }
    let response = app(state.clone()).oneshot(builder.body(Body::from(body.clone())).unwrap()).await.unwrap();
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);

    // 同一Nonceのリプレイ
    let headers = sign(&state.settings.service_auth_secret, "POST", "/api/v1/content/render", &body);
    let mut b1 = Request::builder().method("POST").uri("/api/v1/content/render").header("content-type", "application/json");
    for (k, v) in &headers { b1 = b1.header(k, v); }
    let r1 = app(state.clone()).oneshot(b1.body(Body::from(body.clone())).unwrap()).await.unwrap();
    assert_eq!(r1.status(), StatusCode::OK);
    let mut b2 = Request::builder().method("POST").uri("/api/v1/content/render").header("content-type", "application/json");
    for (k, v) in &headers { b2 = b2.header(k, v); }
    let r2 = app(state.clone()).oneshot(b2.body(Body::from(body)).unwrap()).await.unwrap();
    assert_eq!(r2.status(), StatusCode::UNAUTHORIZED);
    let bytes = to_bytes(r2.into_body(), 4096).await.unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(json["error"]["code"], "SERVICE_AUTH_REPLAYED");
}

/* ---------- §15.2 コンテンツテスト ---------- */

#[tokio::test]
async fn render_sanitizes_and_preview_extracts_structure() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let md = "# 見出し\n\n本文 **強調**\n\n<script>alert(1)</script>\n\n[link](javascript:alert(1))\n\n![img](https://example.com/a.png)";
    let (status, body) = call(&state, "POST", "/api/v1/content/render", Some(json!({"content": md})), None).await;
    assert_eq!(status, StatusCode::OK);
    let html = body["data"]["html"].as_str().unwrap();
    assert_eq!(body["data"]["sanitized"], true);
    assert!(html.contains("<h1>"));
    assert!(html.contains("<strong>強調</strong>"));
    assert!(!html.contains("<script"));
    assert!(!html.contains("javascript:"));
    assert!(html.contains("https://example.com/a.png"));

    let (status, preview) = call(&state, "POST", "/api/v1/content/preview", Some(json!({"title": "T", "content": "## 章1\n\n段落です。\n\n## 章2\n\n続き。"})), None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(preview["data"]["headings"].as_array().unwrap().len(), 2);
    assert!(preview["data"]["reading_minutes"].as_u64().unwrap() >= 1);
    assert!(preview["data"]["excerpt"].as_str().unwrap().contains("段落です"));
}

#[tokio::test]
async fn invalid_json_and_empty_content_are_rejected() {
    let state = state_with_user("admin@example.com", kotobuki_api::models::Role::SuperAdmin).await;
    let (status, _) = call(&state, "POST", "/api/v1/content/render", Some(json!({"content": ""})), None).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    // 不正JSON
    let body = b"{not json";
    let headers = sign(&state.settings.service_auth_secret, "POST", "/api/v1/content/render", body);
    let mut builder = Request::builder().method("POST").uri("/api/v1/content/render").header("content-type", "application/json");
    for (k, v) in &headers { builder = builder.header(k, v); }
    let response = app(state.clone()).oneshot(builder.body(Body::from(body.to_vec())).unwrap()).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn audit_log_records_auth_events_without_secrets() {
    let repo = MemoryRepo::new();
    kotobuki_api::repo::seed_dev_user(&repo, "admin@example.com", "test-password-123", kotobuki_api::models::Role::SuperAdmin).await.unwrap();
    let state = AppState::new(settings(), Arc::new(repo.clone()));
    full_enroll(&state, "admin@example.com").await;
    let log = repo.audit_log().await;
    let actions: Vec<&str> = log.iter().map(|a| a.action.as_str()).collect();
    assert!(actions.contains(&"login"));
    assert!(actions.contains(&"2fa_confirm"));
    // 機密情報がログに含まれない
    for entry in &log {
        assert!(!entry.action.contains("test-password"));
        assert!(!entry.result.contains("test-password"));
    }
}