use super::*;
use lettre::{
    transport::smtp::authentication::Credentials, AsyncSmtpTransport, AsyncTransport, Message,
    Tokio1Executor,
};
use std::env;

#[derive(Deserialize, Validate)]
pub(super) struct Invite {
    #[validate(email)]
    email: String,
    role: String,
    id: Option<Uuid>,
}
pub(super) async fn pending(State(s): State<AppState>, h: HeaderMap) -> Response {
    access(&s, &h).await?.check("users.create")?;
    Ok(Json(Value::Array(sqlx::query_scalar("SELECT to_jsonb(i) FROM (SELECT id,email,role,expires_at FROM invitations ORDER BY expires_at DESC)i").fetch_all(pool(&s)?).await?)))
}
pub(super) async fn cancel(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> Response {
    let a = access(&s, &h).await?;
    a.check("users.create")?;
    let mut tx = pool(&s)?.begin().await?;
    let email: String = sqlx::query_scalar("DELETE FROM invitations WHERE id=$1 RETURNING email")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    log(
        &mut tx,
        a.id,
        "invite_cancel",
        &email,
        json!("pending"),
        Value::Null,
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"cancelled":true})))
}
fn mail_error() -> ApiError {
    ApiError::unavailable(
        "MAIL",
        "招待メールを送信できません。SMTP と公開 URL を確認してください。",
    )
}
async fn deliver(email: &str, token: &str) -> Result<(), ApiError> {
    let get = |k: &str| env::var(k).map_err(|_| mail_error());
    let base = get("SUZUME_URL")?;
    if !base.starts_with("https://") || base.contains(['\n', '\r', '#']) {
        return Err(mail_error());
    }
    let message = Message::builder()
        .from(get("SMTP_FROM")?.parse().map_err(|_| mail_error())?)
        .to(email.parse().map_err(|_| mail_error())?)
        .subject("Suzume への招待")
        .body(format!(
            "24時間以内にパスワードを設定してください。\n{base}#/accept?token={token}"
        ))
        .map_err(|_| mail_error())?;
    let mailer = AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&get("SMTP_HOST")?)
        .map_err(|_| mail_error())?
        .credentials(Credentials::new(get("SMTP_USER")?, get("SMTP_PASSWORD")?))
        .build();
    mailer.send(message).await.map_err(|_| mail_error())?;
    Ok(())
}
pub(super) async fn send(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(i): Json<Invite>,
) -> Response {
    let a = access(&s, &h).await?;
    a.check("users.create")?;
    if !s.limiter.check(&format!("invite:{}", a.id), 20, 60).await {
        return Err(ApiError::too_many_requests());
    }
    i.validate()
        .map_err(|_| ApiError::validation("Invalid email."))?;
    if !matches!(i.role.as_str(), "editor" | "viewer") {
        return Err(ApiError::validation("Invite as editor or viewer."));
    }
    let email = i.email.to_lowercase();
    if s.repo.find_user_by_email(&email).await?.is_some() {
        return Err(ApiError::conflict("EXISTS", "User already exists."));
    }
    let token = security::random_token(48);
    let digest = security::sha256_hex(&token);
    let mut tx = pool(&s)?.begin().await?;
    if let Some(id) = i.id {
        sqlx::query_scalar::<_,Uuid>("UPDATE invitations SET digest=$1, expires_at=now()+interval '24 hours' WHERE id=$2 AND email=$3 AND role=$4 RETURNING id").bind(digest).bind(id).bind(&email).bind(&i.role).fetch_one(&mut *tx).await?;
    } else {
        sqlx::query(
            "INSERT INTO invitations VALUES(gen_random_uuid(),$1,$2,$3,now()+interval '24 hours')",
        )
        .bind(&email)
        .bind(&i.role)
        .bind(digest)
        .execute(&mut *tx)
        .await?;
    }
    log(
        &mut tx,
        a.id,
        if i.id.is_some() {
            "invite_resend"
        } else {
            "invite_send"
        },
        &email,
        Value::Null,
        json!({"role":i.role}),
    )
    .await?;
    let link = if !s.settings.is_production() && env::var_os("SMTP_HOST").is_none() {
        Some(format!("#/accept?token={token}"))
    } else {
        deliver(&email, &token).await?;
        None
    };
    tx.commit().await?;
    Ok(Json(json!({"link":link})))
}
#[derive(Deserialize, Validate)]
pub(super) struct Accept {
    token: String,
    #[validate(length(min = 12, max = 256))]
    password: String,
}
pub(super) async fn accept(State(s): State<AppState>, Json(i): Json<Accept>) -> Response {
    i.validate()
        .map_err(|_| ApiError::validation("Password must be 12–256 characters."))?;
    let mut tx = pool(&s)?.begin().await?;
    let (email, role): (String, String) = sqlx::query_as(
        "DELETE FROM invitations WHERE digest=$1 AND expires_at>now() RETURNING email,role",
    )
    .bind(security::sha256_hex(&i.token))
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::validation("招待が無効か期限切れです。"))?;
    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO users(id,email,role,password_hash) VALUES($1,$2,$3,$4)")
        .bind(id)
        .bind(&email)
        .bind(&role)
        .bind(security::hash_password(&i.password)?)
        .execute(&mut *tx)
        .await?;
    log(
        &mut tx,
        id,
        "invite_accept",
        &email,
        json!("pending"),
        json!({"role":role,"active":true}),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"accepted":true})))
}
