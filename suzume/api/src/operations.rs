//! PostgreSQL-backed console operations. The directory view excludes credentials.
use crate::{
    errors::current_request_id, jwt_auth::require_auth, models::Role, security, totp, ApiError,
    AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    routing::{get, post, put},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;
use validator::Validate;
mod invitations;
type Response = Result<Json<Value>, ApiError>;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/console", get(console))
        .route("/directory", get(directory))
        .route("/directory/{id}", put(edit))
        .route("/dashboard", get(dashboard))
        .route("/roles", put(save_role))
        .route("/audit", get(audit))
        .route("/retention", put(retention))
        .route("/history", get(history))
        .route("/2fa/reset", post(reset))
        .route(
            "/invitations",
            get(invitations::pending).post(invitations::send),
        )
        .route(
            "/invitations/{id}",
            axum::routing::delete(invitations::cancel),
        )
        .route("/accept", post(invitations::accept))
}
impl From<sqlx::Error> for ApiError {
    fn from(e: sqlx::Error) -> Self {
        if let Some(db) = e.as_database_error() {
            if db.is_unique_violation() {
                return Self::conflict("DUPLICATE", "Already registered.");
            }
            if db.is_foreign_key_violation() {
                return Self::validation("Unknown or referenced role.");
            }
        }
        if matches!(e, sqlx::Error::RowNotFound) {
            return Self::not_found("MISSING", "Record not found.");
        }
        tracing::error!(kind=?std::mem::discriminant(&e),"Console database error");
        Self::internal()
    }
}
fn pool(s: &AppState) -> Result<&PgPool, ApiError> {
    s.repo
        .pool()
        .ok_or_else(|| ApiError::unavailable("DB_REQUIRED", "PostgreSQL が必要です。"))
}

struct Access {
    id: Uuid,
    role: String,
    grants: Vec<String>,
}
impl Access {
    fn has(&self, key: &str) -> bool {
        self.grants.iter().any(|k| k == key)
    }
    fn check(&self, key: &str) -> Result<(), ApiError> {
        if self.has(key) {
            Ok(())
        } else {
            Err(ApiError::forbidden())
        }
    }
}
async fn access(s: &AppState, h: &HeaderMap) -> Result<Access, ApiError> {
    let id = require_auth(s, h).await?.id;
    let (role, grants) =
        sqlx::query_as("SELECT role,effective FROM directory WHERE id=$1 AND is_active")
            .bind(id)
            .fetch_one(pool(s)?)
            .await?;
    Ok(Access { id, role, grants })
}
pub(crate) async fn log(
    c: &mut PgConnection,
    id: Uuid,
    action: &str,
    target: &str,
    before: Value,
    after: Value,
) -> Result<(), ApiError> {
    sqlx::query("INSERT INTO audit_logs(id,user_id,action,result,request_id,target,before_state,after_state)
 VALUES(gen_random_uuid(),$1,$2,'success',$3,$4,$5,$6)").bind(id).bind(action).bind(current_request_id()).bind(target).bind(before).bind(after).execute(c).await?;
    Ok(())
}
fn catalog(s: &AppState) -> Vec<String> {
    let mut keys = vec![
        "users.read",
        "users.create",
        "users.update",
        "users.delete",
        "audit.read",
    ]
    .into_iter()
    .map(String::from)
    .collect::<Vec<_>>();
    keys.extend(s.plugin_permissions.clone());
    keys
}
async fn console(State(s): State<AppState>, h: HeaderMap) -> Response {
    if s.repo.pool().is_none() {
        require_auth(&s, &h).await?;
        return Ok(Json(json!({"persistent":false})));
    }
    let a = access(&s, &h).await?;
    let mut roles = vec![
        json!({"name":"administrator","grants":["users.read"]}),
        json!({"name":"viewer","grants":[]}),
        json!({"name":"editor","grants":[]}),
    ];
    roles.extend(
        sqlx::query_scalar::<_, Value>("SELECT to_jsonb(r) FROM custom_roles r ORDER BY name")
            .fetch_all(pool(&s)?)
            .await?,
    );
    let days: Option<i32> = sqlx::query_scalar("SELECT days FROM audit_policy")
        .fetch_one(pool(&s)?)
        .await?;
    Ok(Json(
        json!({"persistent":true,"role":a.role,"effective":a.grants,"roles":roles,"catalog":catalog(&s),"days":days}),
    ))
}
#[derive(Deserialize)]
struct RoleInput {
    name: String,
    grants: Vec<String>,
}
async fn save_role(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(mut r): Json<RoleInput>,
) -> Response {
    let a = access(&s, &h).await?;
    a.check("manage_users")?;
    let allowed = catalog(&s);
    if r.name.trim() != r.name
        || r.name.is_empty()
        || r.name.len() > 80
        || Role::parse(&r.name.to_lowercase()).is_some()
        || r.grants.iter().any(|g| !allowed.contains(g))
    {
        return Err(ApiError::validation("Invalid role or permission."));
    }
    r.grants.sort();
    r.grants.dedup();
    let mut tx = pool(&s)?.begin().await?;
    let old: Option<Vec<String>> =
        sqlx::query_scalar("SELECT grants FROM custom_roles WHERE name=$1 FOR UPDATE")
            .bind(&r.name)
            .fetch_optional(&mut *tx)
            .await?;
    sqlx::query("INSERT INTO custom_roles VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET grants=$2")
        .bind(&r.name)
        .bind(&r.grants)
        .execute(&mut *tx)
        .await?;
    log(
        &mut tx,
        a.id,
        "role_save",
        &r.name,
        json!(old),
        json!(r.grants),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct Filter {
    q: String,
    role: String,
    status: String,
    totp: String,
    page: u32,
    sort: String,
    actor: String,
    target: String,
    action: String,
    from: Option<DateTime<Utc>>,
    until: Option<DateTime<Utc>>,
}
async fn directory(State(s): State<AppState>, h: HeaderMap, Query(f): Query<Filter>) -> Response {
    access(&s, &h).await?.check("users.read")?;
    let order = match f.sort.as_str() {
        "recent" => "last_login DESC NULLS LAST",
        "role" => "role,email",
        "desc" => "email DESC",
        _ => "email",
    };
    let sql = format!(
        "SELECT to_jsonb(d) FROM directory d WHERE
 ($1='' OR strpos(lower(email),lower($1))>0 OR strpos(id::text,lower($1))>0)
 AND ($2='' OR role=$2) AND ($3='' OR is_active=($3='active'))
 AND ($4='' OR totp_enabled=($4='enrolled')) ORDER BY {order},id LIMIT 26 OFFSET $5"
    );
    let mut rows = sqlx::query_scalar::<_, Value>(&sql)
        .bind(f.q)
        .bind(f.role)
        .bind(f.status)
        .bind(f.totp)
        .bind(i64::from(f.page) * 25)
        .fetch_all(pool(&s)?)
        .await?;
    let more = rows.len() > 25;
    rows.truncate(25);
    Ok(Json(json!({"rows":rows,"more":more})))
}
#[derive(Deserialize)]
pub(crate) struct Patch {
    pub role: Option<String>,
    pub active: Option<bool>,
    pub manager: Option<bool>,
}
async fn edit(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(p): Json<Patch>,
) -> Response {
    apply(&s, &h, id, p, "user_update").await?;
    Ok(Json(json!({"saved":true})))
}
pub(crate) async fn apply(
    s: &AppState,
    h: &HeaderMap,
    id: Uuid,
    p: Patch,
    action: &str,
) -> Result<(), ApiError> {
    let a = access(s, h).await?;
    if id == a.id {
        return Err(ApiError::forbidden());
    }
    if p.active == Some(false) {
        a.check("users.delete")?
    }
    if p.role.is_some() || p.manager.is_some() || p.active != Some(false) {
        a.check("users.update")?
    }
    let mut tx = pool(&s)?.begin().await?;
    let snapshot="SELECT jsonb_build_object('role',coalesce(custom_role,role),'active',is_active,'permissions',permissions) FROM users WHERE id=$1 FOR UPDATE";
    let old: Value = sqlx::query_scalar(snapshot)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let role = p
        .role
        .as_deref()
        .unwrap_or(old["role"].as_str().ok_or_else(ApiError::internal)?);
    let basic = |r: &str| matches!(r, "viewer" | "editor");
    if !a.has("manage_users")
        && (!basic(role) || !basic(old["role"].as_str().unwrap_or("")) || p.manager.is_some())
    {
        return Err(ApiError::forbidden());
    }
    let custom = Role::parse(role).is_none();
    sqlx::query("UPDATE users SET role=$2,custom_role=$3,is_active=coalesce($4,is_active),permissions=CASE WHEN $2!='administrator' OR $5=false THEN '{}'::text[] WHEN $5=true THEN ARRAY['manage_users'] ELSE permissions END, updated_at=now() WHERE id=$1")
 .bind(id).bind(if custom{"viewer"}else{role}).bind(custom.then_some(role)).bind(p.active).bind(p.manager).execute(&mut *tx).await?;
    if p.active == Some(false) {
        revoke(&mut tx, id).await?
    }
    let after: Value = sqlx::query_scalar(snapshot)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    log(&mut tx, a.id, action, &id.to_string(), old, after).await?;
    tx.commit().await?;
    Ok(())
}
async fn revoke(c: &mut PgConnection, id: Uuid) -> Result<(), ApiError> {
    sqlx::query("UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL")
        .bind(id)
        .execute(&mut *c)
        .await?;
    sqlx::query("DELETE FROM auth_challenges WHERE user_id=$1")
        .bind(id)
        .execute(c)
        .await?;
    Ok(())
}
async fn dashboard(State(s): State<AppState>, h: HeaderMap) -> Response {
    access(&s, &h).await?.check("users.read")?;
    Ok(Json(sqlx::query_scalar("SELECT jsonb_build_object('active',count(*) FILTER(WHERE is_active),'total',count(*),'admins',count(*) FILTER(WHERE role='administrator'),'enrolled',count(*) FILTER(WHERE totp_enabled),
 'sessions',(SELECT count(*) FROM sessions WHERE revoked_at IS NULL AND expires_at>now()),
 'last',(SELECT max(created_at) FROM audit_logs WHERE action IN ('2fa_confirm','2fa_verify') AND result='success'),
 'trend',(SELECT jsonb_agg(to_jsonb(t) ORDER BY day) FROM
 (SELECT d::date AS day,count(l.id) FILTER(WHERE result='success') ok,count(l.id) FILTER(WHERE result='failure') failed
 FROM generate_series(current_date-6,current_date,'1 day') d LEFT JOIN audit_logs l ON l.created_at>=d AND l.created_at<d+interval '1 day' AND action IN ('login','2fa_confirm','2fa_verify') GROUP BY d)t)) FROM users").fetch_one(pool(&s)?).await?))
}
async fn audit(State(s): State<AppState>, h: HeaderMap, Query(f): Query<Filter>) -> Response {
    access(&s, &h).await?.check("audit.read")?;
    let mut rows = sqlx::query_scalar::<_, Value>(
        "SELECT to_jsonb(t) FROM (
 SELECT l.*,u.email actor,tgt.email target_email FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id LEFT JOIN users tgt ON tgt.id::text=coalesce(l.target,l.user_id::text)
 WHERE ($1='' OR strpos(lower(u.email),lower($1))>0 OR l.user_id::text=$1)
 AND ($2='' OR strpos(lower(coalesce(target,l.user_id::text)),lower($2))>0 OR strpos(lower(tgt.email),lower($2))>0)
 AND strpos(lower(action),lower($3))>0 AND ($4::timestamptz IS NULL OR l.created_at>=$4)
 AND ($5::timestamptz IS NULL OR l.created_at<$5)
 ORDER BY l.created_at DESC,l.id DESC LIMIT 51 OFFSET $6)t",
    )
    .bind(f.actor)
    .bind(f.target)
    .bind(f.action)
    .bind(f.from)
    .bind(f.until)
    .bind(i64::from(f.page) * 50)
    .fetch_all(pool(&s)?)
    .await?;
    let more = rows.len() > 50;
    rows.truncate(50);
    Ok(Json(json!({"rows":rows,"more":more})))
}
async fn history(State(s): State<AppState>, h: HeaderMap) -> Response {
    let id = require_auth(&s, &h).await?.id;
    Ok(Json(Value::Array(sqlx::query_scalar("SELECT jsonb_build_object('created_at',created_at,'action',action,'result',result) FROM audit_logs WHERE user_id=$1 AND action IN ('login','2fa_confirm','2fa_verify','2fa_reset','password_change') ORDER BY created_at DESC LIMIT 50").bind(id).fetch_all(pool(&s)?).await?)))
}
#[derive(Deserialize)]
struct Policy {
    days: i32,
}
pub async fn purge(db: &PgPool) -> Result<(), ApiError> {
    sqlx::query("DELETE FROM audit_logs WHERE created_at < now() - (SELECT days FROM audit_policy)*interval '1 day'").execute(db).await?;
    Ok(())
}
async fn retention(State(s): State<AppState>, h: HeaderMap, Json(p): Json<Policy>) -> Response {
    let a = access(&s, &h).await?;
    a.check("manage_users")?;
    if !(0..=3650).contains(&p.days) {
        return Err(ApiError::validation("Expected 0–3650 days."));
    }
    let db = pool(&s)?;
    let mut tx = db.begin().await?;
    let old: Option<i32> = sqlx::query_scalar("SELECT days FROM audit_policy FOR UPDATE")
        .fetch_one(&mut *tx)
        .await?;
    sqlx::query("UPDATE audit_policy SET days=nullif($1,0)")
        .bind(p.days)
        .execute(&mut *tx)
        .await?;
    log(
        &mut tx,
        a.id,
        "retention",
        "audit",
        json!(old),
        json!(p.days),
    )
    .await?;
    tx.commit().await?;
    purge(db).await?;
    Ok(Json(json!({"saved":true})))
}
#[derive(Deserialize)]
struct Reset {
    password: String,
    code: String,
}
async fn reset(State(s): State<AppState>, h: HeaderMap, Json(p): Json<Reset>) -> Response {
    let id = require_auth(&s, &h).await?.id;
    if !s.limiter.check(&format!("reset:{id}"), 3, 60).await {
        return Err(ApiError::too_many_requests());
    }
    let u = s
        .repo
        .find_user_by_id(id)
        .await?
        .ok_or_else(ApiError::forbidden)?;
    let enc = u.totp_secret_enc.ok_or_else(ApiError::forbidden)?;
    let secret = security::decrypt_secret(&s.settings.totp_encryption_key, &enc)?;
    if !security::verify_password(&p.password, &u.password_hash)
        || !totp::check_code(&totp::build_totp(&secret, &u.email)?, &p.code)
    {
        s.repo
            .append_audit(Some(id), "2fa_reset", "failure", &current_request_id())
            .await?;
        return Err(ApiError::forbidden());
    }
    let mut tx = pool(&s)?.begin().await?;
    sqlx::query_scalar::<_,Uuid>("UPDATE users SET totp_enabled=false,totp_secret_enc=NULL,totp_pending_enc=NULL,totp_pending_expires=NULL WHERE id=$1 AND totp_secret_enc=$2 AND password_hash=$3 RETURNING id").bind(id).bind(enc).bind(u.password_hash).fetch_one(&mut *tx).await?;
    revoke(&mut tx, id).await?;
    log(
        &mut tx,
        id,
        "2fa_reset",
        &id.to_string(),
        json!(true),
        json!(false),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"reset":true})))
}

/// Register a trusted extension before building the router. One grant per operation.
impl AppState {
    pub fn register_plugin(
        &mut self,
        id: &str,
        enabled: bool,
        actions: Vec<(&str, axum::routing::MethodRouter<AppState>)>,
    ) {
        if !enabled {
            return;
        }
        let valid = |s: &str| {
            s.starts_with(|c: char| c.is_ascii_lowercase())
                && s.chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        };
        assert!(valid(id), "Invalid plugin id");
        for (action, handler) in actions {
            assert!(valid(action), "Invalid action");
            let permission = format!("plugin.{id}.{action}");
            assert!(
                !self.plugin_permissions.contains(&permission),
                "Duplicate plugin operation"
            );
            self.plugin_permissions.push(permission.clone());
            self.plugin_routes
                .push((format!("/plugins/{id}/{action}"), permission, handler));
        }
    }
}
pub fn plugins(s: &mut AppState) -> Router<AppState> {
    let mut router = Router::new();
    for (path, permission, handler) in std::mem::take(&mut s.plugin_routes) {
        let guard = axum::middleware::from_fn_with_state((s.clone(), permission), plugin_guard);
        router = router.route(&path, handler.layer(guard));
    }
    router
}
async fn plugin_guard(
    State((s, key)): State<(AppState, String)>,
    mut req: axum::extract::Request,
    next: axum::middleware::Next,
) -> Result<axum::response::Response, ApiError> {
    let user = access(&s, req.headers()).await?;
    user.check(&key)?;
    req.extensions_mut().insert(user.id);
    Ok(next.run(req).await)
}
