//! Suzume authentication and authorization API.
mod operations;
pub use operations::purge;
mod auth;
mod config;
mod errors;
mod jwt_auth;
pub mod models;
mod passkeys;
mod rate_limit;
mod recovery;
pub mod repo;
mod request_id;
mod schemas;
mod security;
pub mod setup;
mod tokens;
mod totp;

use axum::{
    routing::{delete, get, post, put},
    Json, Router,
};
use serde::Serialize;
use utoipa::OpenApi;

pub use config::Settings;
pub use errors::ApiError;
pub use rate_limit::RateLimiter;
pub use repo::{MemoryRepo, PgRepo, Repository, SharedRepo};

use crate::errors::ErrorEnvelope;

#[derive(Clone)]
pub struct AppState {
    pub settings: Settings,
    pub repo: SharedRepo,
    pub limiter: RateLimiter,
    pub setup_key: Option<String>,
    plugin_permissions: Vec<String>,
    plugin_routes: Vec<(String, String, axum::routing::MethodRouter<AppState>)>,
}

impl AppState {
    pub fn new(settings: Settings, repo: SharedRepo) -> Self {
        let limiter = RateLimiter::new(settings.rate_limit_enabled);
        Self {
            settings,
            repo,
            limiter,
            setup_key: None,
            plugin_permissions: vec![],
            plugin_routes: vec![],
        }
    }
}

#[derive(Serialize, utoipa::ToSchema)]
struct HealthResponse {
    status: &'static str,
}

#[derive(OpenApi)]
#[openapi(
    info(
        title = "Suzume API",
        version = "0.1.0",
        description = "Reusable authentication, TOTP, session, user and authorization API"
    ),
    paths(
        setup::status,
        setup::initialize,
        auth::login,
        auth::verify_2fa,
        auth::enroll_2fa,
        auth::confirm_2fa,
        auth::refresh,
        auth::logout,
        auth::logout_all,
        auth::list_sessions,
        auth::me,
        auth::change_password,
        auth::create_user,
        auth::list_users,
        auth::update_user,
        auth::disable_user,
        passkeys::list_passkeys,
        passkeys::start_registration,
        passkeys::finish_registration,
        passkeys::delete_passkey,
        passkeys::start_authentication,
        passkeys::finish_authentication,
        recovery::request_recovery,
        recovery::list_requests,
        recovery::approve_request,
        recovery::reject_request,
        recovery::complete_recovery,
        recovery::list_notifications,
        recovery::mark_notification_read,
        health,
        ready
    ),
    components(schemas(
        setup::SetupRequest,
        setup::SetupStatus,
        auth::CreateUserRequest,
        auth::UpdateUserRequest,
        schemas::LoginRequest,
        schemas::ChallengeResponse,
        schemas::TotpVerifyRequest,
        schemas::EnrollRequest,
        schemas::EnrollResponse,
        schemas::EnrollConfirmRequest,
        schemas::TokenResponse,
        schemas::RefreshRequest,
        schemas::LogoutRequest,
        schemas::PasswordChangeRequest,
        schemas::PasswordChangeResponse,
        schemas::RevokedResponse,
        schemas::SessionResponse,
        schemas::DisabledResponse,
        schemas::MeResponse,
        schemas::PasskeyRegistrationStartRequest,
        schemas::PasskeyChallengeResponse,
        schemas::PasskeyRegistrationFinishRequest,
        schemas::PasskeyAuthenticationStartRequest,
        schemas::PasskeyAuthenticationFinishRequest,
        schemas::PasskeyResponse,
        schemas::RecoveryRequestInput,
        schemas::RecoverySubmittedResponse,
        schemas::RecoveryRequestResponse,
        schemas::RecoveryApprovalInput,
        schemas::RecoveryRejectionInput,
        schemas::RecoveryApprovalResponse,
        schemas::RecoveryCompleteInput,
        schemas::NotificationResponse,
        models::Permission,
        errors::ErrorEnvelope,
        HealthResponse
    )),
    tags(
        (name = "auth", description = "Authentication and session management (Argon2id + TOTP + JWT)"),
        (name = "users", description = "User and role management"),
        (name = "passkeys", description = "Passkey registration and authentication"),
        (name = "recovery", description = "Administrator-verified account recovery")
    )
)]
pub struct ApiDoc;

pub fn openapi_doc() -> utoipa::openapi::OpenApi {
    let mut doc = ApiDoc::openapi();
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

pub fn app(mut state: AppState) -> Router {
    let auth_routes = Router::new()
        .merge(operations::routes())
        .merge(operations::plugins(&mut state))
        .route("/setup", get(setup::status).post(setup::initialize))
        .route("/login", post(auth::login))
        .route("/2fa/verify", post(auth::verify_2fa))
        .route("/2fa/enroll", post(auth::enroll_2fa))
        .route("/2fa/confirm", post(auth::confirm_2fa))
        .route("/refresh", post(auth::refresh))
        .route("/logout", post(auth::logout))
        .route("/logout-all", post(auth::logout_all))
        .route("/sessions", get(auth::list_sessions))
        .route("/passkeys", get(passkeys::list_passkeys))
        .route(
            "/passkeys/register/start",
            post(passkeys::start_registration),
        )
        .route(
            "/passkeys/register/finish",
            post(passkeys::finish_registration),
        )
        .route("/passkeys/{id}", delete(passkeys::delete_passkey))
        .route(
            "/passkeys/authenticate/start",
            post(passkeys::start_authentication),
        )
        .route(
            "/passkeys/authenticate/finish",
            post(passkeys::finish_authentication),
        )
        .route(
            "/recovery/requests",
            get(recovery::list_requests).post(recovery::request_recovery),
        )
        .route(
            "/recovery/requests/{id}/approve",
            post(recovery::approve_request),
        )
        .route(
            "/recovery/requests/{id}/reject",
            post(recovery::reject_request),
        )
        .route("/recovery/complete", post(recovery::complete_recovery))
        .route("/notifications", get(recovery::list_notifications))
        .route(
            "/notifications/{id}/read",
            post(recovery::mark_notification_read),
        )
        .route("/me", get(auth::me))
        .route("/password", post(auth::change_password))
        .route("/users", get(auth::list_users).post(auth::create_user))
        .route("/users/{id}", put(auth::update_user))
        .route("/users/{id}/disable", post(auth::disable_user));

    let mut router = Router::new()
        .route("/health", get(health))
        .route("/ready", get(ready))
        .route("/openapi.json", get(openapi))
        .nest("/api/v1/auth", auth_routes);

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
    use std::sync::Arc;

    use super::*;

    pub fn test_settings() -> Settings {
        Settings {
            app_env: "test".into(),
            port: 8080,
            jwt_signing_key: "test jwt signing key with enough length!!".into(),
            totp_encryption_key: [42u8; 32],
            jwt_issuer: "suzume-api".into(),
            jwt_audience: "suzume-console".into(),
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
    async fn health_is_public() {
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/health")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert!(response.headers().get("x-request-id").is_some());
    }

    #[tokio::test]
    async fn readiness_reports_memory_repo_in_dev() {
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/ready")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn openapi_lists_auth_and_user_paths() {
        let response = app(test_state())
            .oneshot(
                Request::builder()
                    .uri("/openapi.json")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let body = to_bytes(response.into_body(), 1_000_000).await.unwrap();
        let json: Value = serde_json::from_slice(&body).unwrap();
        let paths = json["paths"].as_object().unwrap();
        assert!(paths.contains_key("/api/v1/auth/login"));
        assert!(paths.contains_key("/api/v1/auth/2fa/verify"));
        assert!(paths.contains_key("/api/v1/auth/sessions"));
        assert!(paths.contains_key("/api/v1/auth/users"));
    }
}
