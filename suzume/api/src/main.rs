//! エントリポイント (仕様書 §13 / Herokuデプロイ)
//!   web:     ./target/release/suzume-api
//!   release: ./target/release/suzume-api migrate
//!   openapi: ./target/release/suzume-api openapi > openapi.json
use std::{env, net::SocketAddr, sync::Arc};

use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::EnvFilter;

use suzume_api::{app, AppState, MemoryRepo, PgRepo, Settings};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| {
            EnvFilter::new(env::var("LOG_LEVEL").unwrap_or_else(|_| "info".into()))
        }))
        .json()
        .init();

    let settings = Settings::from_env()?;
    let command = env::args().nth(1).unwrap_or_default();

    // DB接続: 本番は必須 (fail-closed §14.3)、開発はインメモリ fallback
    let database_url = env::var("DATABASE_URL").unwrap_or_default();
    let pool = if database_url.trim().is_empty() {
        if settings.is_production() {
            return Err("DATABASE_URL must be configured in production".into());
        }
        None
    } else {
        Some(
            PgPoolOptions::new()
                .max_connections(10)
                .connect(&database_url)
                .await?,
        )
    };

    // マイグレーションはデプロイ時の専用処理 (§13.2)
    if command == "migrate" {
        let pool = pool.ok_or("DATABASE_URL is required for migrate")?;
        sqlx::migrate!("./migrations").run(&pool).await?;
        tracing::info!("migrations applied");
        return Ok(());
    }

    // 初期管理者作成 (本番ブートストラップ用 §11.3): ADMIN_EMAIL / ADMIN_PASSWORD を環境変数で渡す
    if command == "create-admin" {
        let pool = pool.ok_or("DATABASE_URL is required for create-admin")?;
        let email = env::var("ADMIN_EMAIL").map_err(|_| "ADMIN_EMAIL is required")?;
        let password = env::var("ADMIN_PASSWORD").map_err(|_| "ADMIN_PASSWORD is required")?;
        let repo = PgRepo::new(pool);
        let id = suzume_api::repo::seed_dev_user(
            &repo,
            &email,
            &password,
            suzume_api::models::Role::Administrator,
            vec![suzume_api::models::Permission::ManageUsers],
        )
        .await?;
        tracing::info!(%id, %email, "administrator ready");
        return Ok(());
    }

    if command == "openapi" {
        println!(
            "{}",
            serde_json::to_string_pretty(&suzume_api::openapi_doc())?
        );
        return Ok(());
    }

    let repo: suzume_api::SharedRepo = match pool {
        Some(pool) => Arc::new(PgRepo::new(pool)),
        None => {
            tracing::warn!(
                "DATABASE_URL is not set — using in-memory repository (development only)"
            );
            let memory = MemoryRepo::new();
            // 開発用シード (本番は /auth/users または migrate 後の CLI で作成 §11.3)
            suzume_api::repo::seed_dev_user(
                &memory,
                &env::var("DEV_ADMIN_EMAIL").unwrap_or_else(|_| "admin@example.com".into()),
                &env::var("DEV_ADMIN_PASSWORD").unwrap_or_else(|_| "dev-only-password-123".into()),
                suzume_api::models::Role::Administrator,
                vec![suzume_api::models::Permission::ManageUsers],
            )
            .await?;
            Arc::new(memory)
        }
    };

    let port = settings.port;
    let address = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(address).await?;

    tracing::info!(%address, env = %settings.app_env, "Suzume API listening");
    axum::serve(listener, app(AppState::new(settings, repo))).await?;
    Ok(())
}
