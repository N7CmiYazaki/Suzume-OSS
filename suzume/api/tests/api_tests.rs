use std::sync::Arc;

use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
};
use serde_json::{json, Value};
use suzume_api::{
    app,
    models::{Permission, Role},
    AppState, MemoryRepo, Settings,
};
use tower::ServiceExt;

fn settings() -> Settings {
    Settings {
        app_env: "test".into(),
        port: 8080,
        jwt_signing_key: "integration-test-jwt-signing-key-32chars!".into(),
        totp_encryption_key: [7u8; 32],
        jwt_issuer: "suzume-api".into(),
        jwt_audience: "suzume-console".into(),
        jwt_access_ttl: 600,
        jwt_refresh_ttl: 604800,
        rate_limit_enabled: true,
    }
}

async fn state_with_user(email: &str, role: Role, permissions: Vec<Permission>) -> AppState {
    let repo = MemoryRepo::new();
    suzume_api::repo::seed_dev_user(&repo, email, "test-password-123", role, permissions)
        .await
        .unwrap();
    AppState::new(settings(), Arc::new(repo))
}

async fn call(
    state: &AppState,
    method: &str,
    path: &str,
    body: Option<Value>,
    bearer: Option<&str>,
) -> (StatusCode, Value) {
    let bytes = body
        .map(|v| serde_json::to_vec(&v).unwrap())
        .unwrap_or_default();
    let mut request = Request::builder().method(method).uri(path);
    if let Some(token) = bearer {
        request = request.header("authorization", format!("Bearer {token}"));
    }
    if !bytes.is_empty() {
        request = request.header("content-type", "application/json");
    }
    let response = app(state.clone())
        .oneshot(request.body(Body::from(bytes)).unwrap())
        .await
        .unwrap();
    let status = response.status();
    let bytes = to_bytes(response.into_body(), 2_000_000).await.unwrap();
    let value = if bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes).unwrap()
    };
    (status, value)
}

fn base32_decode(input: &str) -> Vec<u8> {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut bits = 0u32;
    let mut acc = 0u32;
    let mut out = Vec::new();
    for c in input.chars().filter(|c| *c != '=') {
        let v = ALPHABET
            .iter()
            .position(|a| *a == c.to_ascii_uppercase() as u8)
            .unwrap() as u32;
        acc = (acc << 5) | v;
        bits += 5;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    out
}

fn totp_code(secret: &str, email: &str) -> String {
    totp_rs::TOTP::new(
        totp_rs::Algorithm::SHA1,
        6,
        1,
        30,
        base32_decode(secret),
        Some("Suzume".into()),
        email.to_owned(),
    )
    .unwrap()
    .generate_current()
    .unwrap()
}

async fn full_enroll(state: &AppState, email: &str) -> String {
    let (status, challenge) = call(
        state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": email, "password": "test-password-123"})),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{challenge}");
    let challenge_id = challenge["data"]["challenge_id"].as_str().unwrap();
    let (_, enrollment) = call(
        state,
        "POST",
        "/api/v1/auth/2fa/enroll",
        Some(json!({"challenge_id": challenge_id})),
        None,
    )
    .await;
    let secret = enrollment["data"]["secret_base32"].as_str().unwrap();
    let (_, confirmed) = call(
        state,
        "POST",
        "/api/v1/auth/2fa/confirm",
        Some(json!({"challenge_id": challenge_id, "code": totp_code(secret, email)})),
        None,
    )
    .await;
    confirmed["data"]["access_token"]
        .as_str()
        .unwrap()
        .to_owned()
}

#[tokio::test]
async fn password_login_only_returns_totp_challenge() {
    let state = state_with_user(
        "admin@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let (status, body) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": "admin@example.com", "password": "test-password-123"})),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["data"]["requires_2fa"], true);
    assert!(body["data"].get("access_token").is_none());
}

#[tokio::test]
async fn invalid_credentials_do_not_disclose_accounts() {
    let state = state_with_user(
        "admin@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let (first_status, first) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": "admin@example.com", "password": "wrong"})),
        None,
    )
    .await;
    let (second_status, second) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": "unknown@example.com", "password": "wrong"})),
        None,
    )
    .await;
    assert_eq!(first_status, StatusCode::UNAUTHORIZED);
    assert_eq!(second_status, StatusCode::UNAUTHORIZED);
    assert_eq!(first["error"]["message"], second["error"]["message"]);
}

#[tokio::test]
async fn administrator_without_permission_can_only_list_users() {
    let state = state_with_user("admin@example.com", Role::Administrator, vec![]).await;
    let access = full_enroll(&state, "admin@example.com").await;
    let (list_status, list) = call(&state, "GET", "/api/v1/auth/users", None, Some(&access)).await;
    assert_eq!(list_status, StatusCode::OK);
    assert_eq!(list["data"].as_array().unwrap().len(), 1);

    let (update_status, _) = call(
        &state,
        "PUT",
        format!(
            "/api/v1/auth/users/{}",
            list["data"][0]["id"].as_str().unwrap()
        )
        .as_str(),
        Some(json!({"role": "viewer"})),
        Some(&access),
    )
    .await;
    assert_eq!(update_status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn administrator_with_permission_can_create_and_disable_users() {
    let state = state_with_user(
        "owner@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let access = full_enroll(&state, "owner@example.com").await;
    let (created_status, created) = call(
        &state,
        "POST",
        "/api/v1/auth/users",
        Some(json!({
            "email": "member@example.com",
            "password": "initial-password-123",
            "role": "editor"
        })),
        Some(&access),
    )
    .await;
    assert_eq!(created_status, StatusCode::CREATED);
    let id = created["data"]["id"].as_str().unwrap();

    let (disabled_status, disabled) = call(
        &state,
        "POST",
        format!("/api/v1/auth/users/{id}/disable").as_str(),
        None,
        Some(&access),
    )
    .await;
    assert_eq!(disabled_status, StatusCode::OK);
    assert_eq!(disabled["data"]["disabled"], true);
}

#[tokio::test]
async fn disabling_requires_permission_and_self_demotion_is_denied() {
    let state = state_with_user("admin@example.com", Role::Administrator, vec![]).await;
    let access = full_enroll(&state, "admin@example.com").await;
    let (_, users) = call(&state, "GET", "/api/v1/auth/users", None, Some(&access)).await;
    let own_id = users["data"][0]["id"].as_str().unwrap();

    let (disable_status, _) = call(
        &state,
        "POST",
        format!("/api/v1/auth/users/{own_id}/disable").as_str(),
        None,
        Some(&access),
    )
    .await;
    assert_eq!(disable_status, StatusCode::FORBIDDEN);

    let state = state_with_user(
        "owner@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let access = full_enroll(&state, "owner@example.com").await;
    let (_, users) = call(&state, "GET", "/api/v1/auth/users", None, Some(&access)).await;
    let own_id = users["data"][0]["id"].as_str().unwrap();
    let (role_status, _) = call(
        &state,
        "PUT",
        format!("/api/v1/auth/users/{own_id}").as_str(),
        Some(json!({"role": "viewer"})),
        Some(&access),
    )
    .await;
    assert_eq!(role_status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn only_totp_can_complete_login_after_enrollment() {
    let state = state_with_user(
        "owner@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let (_, challenge) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": "owner@example.com", "password": "test-password-123"})),
        None,
    )
    .await;
    let challenge_id = challenge["data"]["challenge_id"].as_str().unwrap();
    let (_, enrollment) = call(
        &state,
        "POST",
        "/api/v1/auth/2fa/enroll",
        Some(json!({"challenge_id": challenge_id})),
        None,
    )
    .await;
    let secret = enrollment["data"]["secret_base32"].as_str().unwrap();
    let (_, confirmed) = call(
        &state,
        "POST",
        "/api/v1/auth/2fa/confirm",
        Some(json!({
            "challenge_id": challenge_id,
            "code": totp_code(secret, "owner@example.com")
        })),
        None,
    )
    .await;
    assert!(confirmed["data"]["access_token"].is_string());
    assert!(confirmed["data"].get("recovery_codes").is_none());

    let (_, next_challenge) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({"email": "owner@example.com", "password": "test-password-123"})),
        None,
    )
    .await;
    let next_challenge_id = next_challenge["data"]["challenge_id"].as_str().unwrap();
    let path = "/api/v1/auth/2fa/recovery";
    let (status, response) = call(
        &state,
        "POST",
        path,
        Some(json!({"challenge_id": next_challenge_id, "code": "ABCD-EFGH"})),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert!(response.is_null());
    let (_, spec) = call(&state, "GET", "/openapi.json", None, None).await;
    assert!(spec["paths"].get(path).is_none());

    let (status, verified) = call(
        &state, "POST", "/api/v1/auth/2fa/verify",
        Some(json!({"challenge_id": next_challenge_id, "code": totp_code(secret, "owner@example.com")})), None,
    ).await;
    assert_eq!(status, StatusCode::OK);
    assert!(verified["data"]["access_token"].is_string());
    assert!(verified["data"]["refresh_token"].is_string());
}

#[tokio::test]
async fn session_listing_tracks_rotation_and_logout_all_revokes_the_session() {
    let state = state_with_user("owner@example.com", Role::Viewer, vec![]).await;
    let (_, challenge) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({
            "email": "owner@example.com",
            "password": "test-password-123"
        })),
        None,
    )
    .await;
    let challenge_id = challenge["data"]["challenge_id"].as_str().unwrap();
    let (_, enrollment) = call(
        &state,
        "POST",
        "/api/v1/auth/2fa/enroll",
        Some(json!({"challenge_id": challenge_id})),
        None,
    )
    .await;
    let secret = enrollment["data"]["secret_base32"].as_str().unwrap();
    let (_, tokens) = call(
        &state,
        "POST",
        "/api/v1/auth/2fa/confirm",
        Some(json!({
            "challenge_id": challenge_id,
            "code": totp_code(secret, "owner@example.com")
        })),
        None,
    )
    .await;
    let access = tokens["data"]["access_token"].as_str().unwrap();
    let refresh = tokens["data"]["refresh_token"].as_str().unwrap();

    let (status, sessions) = call(&state, "GET", "/api/v1/auth/sessions", None, Some(access)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(sessions["data"].as_array().unwrap().len(), 1);
    assert_eq!(sessions["data"][0]["is_current"], true);
    assert_eq!(sessions["data"][0]["device_name"], "不明な端末");

    let (status, rotated) = call(
        &state,
        "POST",
        "/api/v1/auth/refresh",
        Some(json!({"refresh_token": refresh})),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let rotated_access = rotated["data"]["access_token"].as_str().unwrap();
    let (status, sessions) = call(
        &state,
        "GET",
        "/api/v1/auth/sessions",
        None,
        Some(rotated_access),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(sessions["data"].as_array().unwrap().len(), 1);
    assert_eq!(sessions["data"][0]["is_current"], true);
    assert_eq!(
        call(&state, "GET", "/api/v1/auth/sessions", None, Some(access))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );

    assert_eq!(
        call(
            &state,
            "POST",
            "/api/v1/auth/logout-all",
            None,
            Some(rotated_access)
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(
        call(
            &state,
            "GET",
            "/api/v1/auth/sessions",
            None,
            Some(rotated_access)
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn permissions_apply_to_existing_sessions_and_are_cleared_on_demotion() {
    let state = state_with_user(
        "owner@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let member_id = suzume_api::repo::seed_dev_user(
        state.repo.as_ref(),
        "member@example.com",
        "test-password-123",
        Role::Administrator,
        vec![],
    )
    .await
    .unwrap();
    let owner_token = full_enroll(&state, "owner@example.com").await;
    let member_token = full_enroll(&state, "member@example.com").await;
    let member_url = format!("/api/v1/auth/users/{member_id}");
    let create_url = "/api/v1/auth/users";

    let (status, member) = call(
        &state,
        "PUT",
        &member_url,
        Some(json!({"permissions": ["manage_users"]})),
        Some(&owner_token),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(member["data"]["permissions"], json!(["manage_users"]));

    let (status, _) = call(
        &state,
        "POST",
        create_url,
        Some(json!({
            "email": "editor@example.com",
            "password": "initial-password-123",
            "role": "editor"
        })),
        Some(&member_token),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, _) = call(
        &state,
        "PUT",
        &member_url,
        Some(json!({"permissions": []})),
        Some(&member_token),
    )
    .await;
    assert_eq!(status, StatusCode::CONFLICT);

    let (status, member) = call(
        &state,
        "PUT",
        &member_url,
        Some(json!({"role": "viewer"})),
        Some(&owner_token),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(member["data"]["permissions"], json!([]));
    let (status, _) = call(&state, "GET", create_url, None, Some(&member_token)).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn administrator_verified_recovery_revokes_authenticators_and_notifies_user() {
    let state = state_with_user(
        "owner@example.com",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await;
    let member_id = suzume_api::repo::seed_dev_user(
        state.repo.as_ref(),
        "member@example.com",
        "test-password-123",
        Role::Viewer,
        vec![],
    )
    .await
    .unwrap();
    let owner_token = full_enroll(&state, "owner@example.com").await;
    let member_token = full_enroll(&state, "member@example.com").await;

    let (status, submitted) = call(
        &state,
        "POST",
        "/api/v1/auth/recovery/requests",
        Some(json!({
            "email": "member@example.com",
            "details": "認証アプリとパスキーを利用できなくなりました。"
        })),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(submitted["data"]["submitted"], true);

    let (status, requests) = call(
        &state,
        "GET",
        "/api/v1/auth/recovery/requests",
        None,
        Some(&owner_token),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let request_id = requests["data"][0]["id"].as_str().unwrap();

    let (status, approved) = call(
        &state,
        "POST",
        &format!("/api/v1/auth/recovery/requests/{request_id}/approve"),
        Some(json!({
            "identity_verified": true,
            "identity_method": "管理画面に登録済みの電話番号へ折返し確認",
            "verification_notes": "本人が申請内容と登録情報を一致させて回答しました。"
        })),
        Some(&owner_token),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let recovery_token = approved["data"]["recovery_token"].as_str().unwrap();

    let (status, _) = call(
        &state,
        "POST",
        "/api/v1/auth/recovery/complete",
        Some(json!({
            "recovery_token": recovery_token,
            "new_password": "new-password-123"
        })),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        call(&state, "GET", "/api/v1/auth/me", None, Some(&member_token))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );

    let member = state
        .repo
        .find_user_by_id(member_id)
        .await
        .unwrap()
        .unwrap();
    assert!(!member.totp_enabled);
    let (status, _) = call(
        &state,
        "POST",
        "/api/v1/auth/login",
        Some(json!({
            "email": "member@example.com",
            "password": "new-password-123"
        })),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);

    let notifications = state.repo.list_notifications(member_id, 50).await.unwrap();
    assert!(notifications
        .iter()
        .any(|notification| notification.kind == "recovery_requested"));
    assert!(notifications
        .iter()
        .any(|notification| notification.kind == "recovery_approved"));
    assert!(notifications
        .iter()
        .any(|notification| notification.kind == "credentials_recovered"));
}

#[tokio::test]
async fn setup_is_guarded_and_only_one_request_wins() {
    let mut state = AppState::new(settings(), Arc::new(MemoryRepo::new()));
    let path = "/api/v1/auth/setup";
    let key = "a".repeat(64);
    let body = json!({"email":"Owner@example.org","password":"long-password-123","setup_key":key});
    assert_eq!(
        call(&state, "POST", path, Some(body.clone()), None).await.0,
        StatusCode::FORBIDDEN
    );
    state.setup_key = Some(key);
    let mut bad = body.clone();
    bad["setup_key"] = json!("wrong");
    assert_eq!(
        call(&state, "POST", path, Some(bad), None).await.0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        call(&state, "GET", path, None, None).await.1["data"]["required"],
        true
    );
    let mut invalid = body.clone();
    invalid["password"] = json!("short");
    assert_eq!(
        call(&state, "POST", path, Some(invalid), None).await.0,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let (a, b) = tokio::join!(
        call(&state, "POST", path, Some(body.clone()), None),
        call(&state, "POST", path, Some(body), None)
    );
    let mut statuses = [a.0, b.0];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::OK, StatusCode::CONFLICT]);
    let users = state.repo.list_users().await.unwrap();
    assert_eq!(users.len(), 1);
    assert_eq!(users[0].email, "owner@example.org");
    assert_eq!(users[0].role, Role::Administrator);
    assert_eq!(users[0].permissions, vec![Permission::ManageUsers]);
    assert!(!users[0].totp_enabled);
    assert_eq!(
        call(&state, "GET", path, None, None).await.1["data"]["required"],
        false
    );
}

#[sqlx::test(migrations = "./migrations")]
#[ignore = "requires a disposable PostgreSQL server with CREATEDB"]
async fn console_operations(pool: sqlx::PgPool) {
    let repo = suzume_api::PgRepo::new(pool.clone());
    suzume_api::repo::seed_dev_user(
        &repo,
        "owner@example.org",
        "test-password-123",
        Role::Administrator,
        vec![Permission::ManageUsers],
    )
    .await
    .unwrap();
    let mut state = AppState::new(settings(), Arc::new(repo));
    state.register_plugin(
        "reports",
        true,
        vec![(
            "read",
            axum::routing::get(|| async { axum::Json(json!({"ok":true})) }),
        )],
    );
    let owner = full_enroll(&state, "owner@example.org").await;
    let admin = Some(owner.as_str());
    macro_rules! ok {
        ($method:literal,$path:expr,$body:expr,$auth:expr) => {{
            let (status, data) = call(
                &state,
                $method,
                &format!("/api/v1/auth/{}", $path),
                $body,
                $auth,
            )
            .await;
            assert_eq!(status, StatusCode::OK, "{} {data}", $path);
            data
        }};
    }
    assert_eq!(ok!("GET", "dashboard", None, admin)["sessions"], 1);
    assert_eq!(ok!("GET", "console", None, admin)["role"], "administrator");
    let mut invite = json!({"email":"guest@example.org","role":"viewer"});
    let first = ok!("POST", "invitations", Some(invite.clone()), admin);
    invite["id"] = ok!("GET", "invitations", None, admin)[0]["id"].clone();
    let second = ok!("POST", "invitations", Some(invite), admin);
    let accept = |v: &Value| {
        Some(
            json!({"token":v["link"].as_str().unwrap().split('=').last().unwrap(),"password":"test-password-123"}),
        )
    };
    assert_eq!(
        call(&state, "POST", "/api/v1/auth/accept", accept(&first), None)
            .await
            .0,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    ok!("POST", "accept", accept(&second), None);
    assert_eq!(
        call(&state, "POST", "/api/v1/auth/accept", accept(&second), None)
            .await
            .0,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let guest = full_enroll(&state, "guest@example.org").await;
    assert_eq!(
        call(&state, "GET", "/api/v1/auth/directory", None, Some(&guest))
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    let row = ok!("GET", "directory?q=guest&sort=recent", None, admin)["rows"][0].clone();
    assert!(row.get("password_hash").is_none());
    ok!(
        "PUT",
        "roles",
        Some(json!({"name":"support","grants":["users.read"]})),
        admin
    );
    let path = format!("directory/{}", row["id"].as_str().unwrap());
    ok!("PUT", &path, Some(json!({"role":"support"})), admin);
    assert_eq!(
        ok!("GET", "directory?role=support", None, Some(&guest))["rows"][0]["effective"],
        json!(["users.read"])
    );
    assert_eq!(
        call(&state, "GET", "/api/v1/auth/audit", None, Some(&guest))
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        ok!("GET", "audit?action=user_update&actor=owner", None, admin)["rows"][0]["before_state"]
            ["role"],
        "viewer"
    );
    assert_eq!(
        call(
            &state,
            "GET",
            "/api/v1/auth/plugins/reports/read",
            None,
            Some(&guest)
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    ok!(
        "PUT",
        "roles",
        Some(
            json!({"name":"support","grants":["users.read","users.update","plugin.reports.read"]})
        ),
        admin
    );
    assert_eq!(
        ok!("GET", "plugins/reports/read", None, Some(&guest))["ok"],
        true
    );
    let owner_id = ok!("GET", "directory?q=owner", None, admin)["rows"][0]["id"]
        .as_str()
        .unwrap()
        .to_string();
    assert_eq!(
        call(
            &state,
            "PUT",
            &format!("/api/v1/auth/directory/{owner_id}"),
            Some(json!({"role":"viewer"})),
            Some(&guest)
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    ok!("PUT", &path, Some(json!({"active":false})), admin);
    assert_eq!(
        call(&state, "GET", "/api/v1/auth/history", None, Some(&guest))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    sqlx::query("INSERT INTO audit_logs(id,action,result,request_id,created_at) VALUES(gen_random_uuid(),'old','success','old',now()-interval '31 days')").execute(&pool).await.unwrap();
    ok!("PUT", "retention", Some(json!({"days":30})), admin);
    assert_eq!(
        ok!("GET", "audit?action=old", None, admin)["rows"],
        json!([])
    );
    sqlx::query("INSERT INTO users(id,email,password_hash) SELECT gen_random_uuid(),n||'@example.org','unused' FROM generate_series(1,25)n").execute(&pool).await.unwrap();
    assert_eq!(ok!("GET", "directory", None, admin)["more"], true);
    assert_eq!(
        ok!("GET", "directory?page=1", None, admin)["rows"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
}
