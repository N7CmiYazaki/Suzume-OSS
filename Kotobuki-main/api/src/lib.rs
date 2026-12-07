//! Kotobuki / MIRAI JOURNAL — Heroku Rust API
//! 仕様書: heroku_rust_backend_specification.md v1.0
//!
//! モジュール対応 (仕様書 §12):
//!   routes/handlers = auth.rs / content.rs
//!   services        = auth.rs(flow) / tokens.rs / totp.rs / security.rs
//!   repositories    = repo.rs (Pg + Memory)
//!   middleware      = service_auth.rs / jwt_auth.rs / rate_limit.rs / request_id.rs
//!   models/schemas  = models.rs / schemas.rs
//!   security        = security.rs
//!   errors          = errors.rs
//!   openapi         = ApiDoc (本ファイル)
mod auth;
mod config;
mod content;
mod errors;
mod jwt_auth;
pub mod models;
mod rate_limit;
pub mod repo;
mod request_id;
mod schemas;
mod security;
mod service_auth;
mod tokens;
mod totp;

use std::sync::Arc;

use axum::{
    routing::{get, post},
    Json, Router,
};
use serde::Serialize;
use utoipa::OpenApi;

pub use config::Settings;
pub use errors::ApiError;
pub use rate_limit::RateLimiter;
pub use repo::{MemoryRepo, PgRepo, Repository, SharedRepo};

use crate::{
    content::{preview_content, render_content, sanitize_content, validate_content},
    errors::ErrorEnvelope,
    service_auth::verify_service_signature,
};

#[derive(Clone)]
pub struct AppState {
    pub settings: Settings,
    pub repo: SharedRepo,
    pub limiter: RateLimiter,
}

impl AppState {
    pub fn new(settings: Settings, repo: SharedRepo) -> Self {
        let limiter = RateLimiter::new(settings.rate_limit_enabled);
        Self { settings, repo, limiter }
    }
}

#[derive(Serialize, utoipa::ToSchema)]
struct HealthResponse {
    status: &'static str,
}

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Kotobuki / MIRAI JOURNAL API",
        version = "0.2.0",
        description = "Heroku Rust API — 認証・コンテンツ処理・セキュリティ制御 (仕様書 v1.0)"
    ),
    paths(
        auth::login,
        auth::verify_2fa,
        auth::enroll_2fa,
        auth::confirm_2fa,
        auth::recovery,
        auth::refresh,
        auth::logout,
        auth::logout_all,
        auth::me,
        auth::change_password,
        auth::create_user,
        auth::disable_user,
        content::render_content,
        content::sanitize_content,
        content::validate_content,
        content::preview_content,
        health,
        ready
    ),
    components(schemas(
        auth::CreateUserRequest,
        content::ContentRequest,
        content::RenderResponse,
        content::ValidationResponse,
        content::SanitizedHtml,
        schemas::LoginRequest,
        schemas::ChallengeResponse,
        schemas::TotpVerifyRequest,
        schemas::EnrollRequest,
        schemas::EnrollResponse,
        schemas::EnrollConfirmRequest,
        schemas::EnrollConfirmResponse,
        schemas::RecoveryRequest,
        schemas::TokenResponse,
        schemas::RefreshRequest,
        schemas::LogoutRequest,
        schemas::PasswordChangeRequest,
        schemas::MeResponse,
        schemas::PreviewRequest,
        schemas::PreviewResponse,
        schemas::PreviewHeading,
        errors::ErrorEnvelope,
        HealthResponse
    )),
    tags(
        (name = "auth", description = "認証・セッション管理 (Argon2id + TOTP + JWT)"),
        (name = "content", description = "コンテンツ検証・Markdownレンダリング・サニタイズ")
    )
)]
pub struct ApiDoc;

pub fn openapi_doc() -> utoipa::openapi::OpenApi {
    let mut doc = ApiDoc::openapi();
    // Bearer JWT セキュリティスキーム
    let components = doc.components.get_or_insert_with(Default::default);
    components.add_security_scheme(
        "bearer",
        utoipa::openapi::security::SecurityScheme::Http(
            utoipa::openapi::security::HttpBuilder::new()
                .scheme(utoipa::openapi::security::HttpAuthScheme::Bearer)
                .bearer_format("JWT")
                .build(),
        ),
    );
    doc
}

pub fn app(state: AppState) -> Router {
    let service_layer = axum::middleware::from_fn_with_state(
        state.clone(),
        verify_service_signature,
    );

    let auth_routes = Router::new()
        .route("/login", post(auth::login))
        .route("/2fa/verify", post(auth::verify_2fa))
        .route("/2fa/enroll", post(auth::enroll_2fa))
        .route("/2fa/confirm", post(auth::confirm_2fa))
        .route("/2fa/recovery", post(auth::recovery))
        .route("/refresh", post(auth::refresh))
        .route("/logout", post(auth::logout))
        .route("/logout-all", post(auth::logout_all))
        .route("/me", get(auth::me))
        .route("/password", post(auth::change_password))
        .route("/users", post(auth::create_user))
        .route("/users/{id}/disable", post(auth::disable_user))
        .route_layer(service_layer.clone());

    let content_routes = Router::new()
        .route("/render", post(render_content))
        .route("/sanitize", post(sanitize_content))
        .route("/validate", post(validate_content))
        .route("/preview", post(preview_content))
        .route_layer(service_layer);

    let mut router = Router::new()
        .route("/health", get(health))
        .route("/ready", get(ready))
        .route("/openapi.json", get(openapi))
        .nest("/api/v1/auth", auth_routes)
        .nest("/api/v1/content", content_routes);

    // Swagger UI は開発環境のみ (§7.4)
    if !state.settings.is_production() {
        router = router.merge(
            utoipa_swagger_ui::SwaggerUi::new("/swagger-ui")
                .url("/api-docs/openapi.json", openapi_doc()),
        );
    }

    router
        .layer(axum::middleware::from_fn(request_id::assign_request_id))
        .with_state(state)
}

#[utoipa::path(
    get,
    path = "/health",
    responses((status = 200, description = "Process is alive", body = HealthResponse))
)]
async fn health() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

#[utoipa::path(
    get,
    path = "/ready",
    responses(
        (status = 200, description = "Database is available", body = HealthResponse),
        (status = 503, description = "Database is unavailable", body = ErrorEnvelope)
    )
)]
async fn ready(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> Result<Json<HealthResponse>, ApiError> {
    state.repo.ping().await?;
    Ok(Json(HealthResponse { status: "ready" }))
}

async fn openapi() -> Json<utoipa::openapi::OpenApi> {
    Json(openapi_doc())
}

#[cfg(test)]
pub(crate) mod testutil {
    use super::*;

    pub fn test_settings() -> Settings {
        Settings {
            app_env: "test".into(),
            port: 8080,
            service_auth_secret: "test service secret with enough length!!".into(),
            jwt_signing_key: "test jwt signing key with enough length!!".into(),
            totp_encryption_key: [42u8; 32],
            jwt_issuer: "kotobuki-api".into(),
            jwt_audience: "kotobuki-console".into(),
            jwt_access_ttl: 600,
            jwt_refresh_ttl: 604800,
            rate_limit_enabled: true,
        }
    }

    pub fn test_state() -> AppState {
        AppState::new(test_settings(), Arc::new(MemoryRepo::new()))
    }
}

#[cfg(test)]
mod tests {
    use axum::{
        body::{to_bytes, Body},
        http::{Request, StatusCode},
    };
    use serde_json::Value;
    use tower::ServiceExt;

    use super::{app, testutil::test_state};

    #[tokio::test]
    async fn health_is_public_and_does_not_require_a_database() {
        let response = app(test_state())
            .oneshot(Request::builder().uri("/health").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers().get("x-request-id").is_some());
    }

    #[tokio::test]
    async fn content_endpoint_rejects_requests_without_service_signature() {
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/content/render")
                    .header("content-type", "application/json")
                    .body(Body::from(r##"{"content":"# title"}"##))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = response.status();
        let body = to_bytes(response.into_body(), 1024).await.unwrap();
        let json: Value = serde_json::from_slice(&body).unwrap();

        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(json["success"], false);
        assert_eq!(json["error"]["code"], "SERVICE_AUTH_MISSING");
        assert!(json["error"]["request_id"].is_string());
    }

    #[tokio::test]
    async fn auth_endpoint_also_requires_service_signature() {
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/auth/login")
                    .header("content-type", "application/json")
                    .body(Body::from(r##"{"email":"a@b.com","password":"x"}"##))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn readiness_reports_memory_repo_in_dev() {
        let response = app(test_state())
            .oneshot(Request::builder().uri("/ready").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn openapi_lists_auth_and_content_paths() {
        let response = app(test_state())
            .oneshot(Request::builder().uri("/openapi.json").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 1_000_000).await.unwrap();
        let json: Value = serde_json::from_slice(&body).unwrap();
        let paths = json["paths"].as_object().unwrap();
        assert!(paths.contains_key("/api/v1/auth/login"));
        assert!(paths.contains_key("/api/v1/auth/2fa/verify"));
        assert!(paths.contains_key("/api/v1/content/preview"));
    }
}