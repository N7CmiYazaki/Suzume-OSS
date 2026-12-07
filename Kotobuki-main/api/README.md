# Kotobuki / MIRAI JOURNAL — Heroku Rust API

`heroku_rust_backend_specification.md` v1.0 に準拠したバックエンドAPI。
認証・認可・コンテンツ処理・セキュリティ制御を担当し、公開サイトは静的配信のままHerokuに直接接続しない。

## 実装状況 (仕様書トレース)

| 仕様 | 実装 |
|---|---|
| AUTH-001〜010 | `src/auth.rs` — login (Argon2id) / 2fa verify・enroll・confirm・recovery / refresh (ローテーション+再利用検知) / logout / logout-all / me / password / users / disable |
| §4.2 Argon2id | `src/security.rs` — OWASPパラメータ (m=19MiB, t=2, p=1)、ユーザー毎Salt、平文保存禁止 |
| §4.3 TOTP | `src/totp.rs` — RFC 6238 / 6桁 / 30秒 / SHA-1 / ±1ステップ。秘密情報はAES-256-GCM+鍵バージョン (`security.rs`) |
| §4.5 リカバリー | 8コード・ハッシュ保存・1回限り・再発行で全失効 |
| §4.6 セッション | `src/tokens.rs` — JWT (sub/iss/aud/iat/exp/jti/role/sid) 10分、不透明Refresh 7日 (ハッシュ保存・ローテーション) |
| CONT-001〜005 | `src/content.rs` — pulldown-cmark + ammonia (ホワイトリスト)、`SanitizedHtml` 型で検証済み/未検証を区別、preview (見出し・抜粋・読了時間) |
| §5.2 サービス間認証 | `src/service_auth.rs` — HMAC-SHA256 (method/path/timestamp/nonce/body-hash)、±300秒、Nonce永続化でリプレイ拒否 |
| §5.3 レート制限 | `src/rate_limit.rs` — login 5回/分/アカウント + 20回/分/IP、2fa 5回/分、refresh 30回/分、password 3回/分 |
| §9 DB | `migrations/0001〜0006` — users / sessions / recovery_codes / audit_logs / service_nonces / auth_challenges |
| §10 認可 | `src/jwt_auth.rs` — super_admin / admin / editor / viewer。サーバー側で必ず検証 |
| §14 監査 | 認証・2FA・リカバリー・パスワード変更・権限変更を記録。機密情報は記録しない |
| API-001/002 | utoipa OpenAPI (`/openapi.json`)、共通エラー形式 `{success:false, error:{code,message,request_id}}` |
| SYS-001/002 | `/health` / `/ready` (DB ping、fail-closed) |
| §17 型同期 | `cargo run -- openapi > openapi.json` → `node scripts/gen-api-types.mjs` (リポジトリルート) |

## ローカル実行

```sh
cp .env.example .env   # 各鍵に32文字以上のランダム値を設定
cargo run              # DATABASE_URL 未設定時はインメモリ+devシード (開発のみ)
cargo test             # §15 統合テスト (Postgres不要)
```

本番 (Heroku):

```sh
heroku config:set APP_ENV=production DATABASE_URL=... SERVICE_AUTH_SECRET=... JWT_SIGNING_KEY=... TOTP_ENCRYPTION_KEY=...
git push heroku main   # Procfile: release=migrate, web=server
```

- 本番は `DATABASE_URL` 必須 (未設定なら起動拒否)
- マイグレーションは release フェーズで実行 (Web起動時には実行しない)
- Swagger UI (`/swagger-ui`) は `APP_ENV != production` のみ
- 初期管理者は `/api/v1/auth/users` (super_admin) または devシードで作成。初期パスワードはソースにハードコードしない

## サービス間署名 (Workers BFF → API)

```
canonical = "{METHOD}\n{path+query}\n{timestamp}\n{nonce}\n{sha256hex(body)}"
x-kotobuki-signature = hex(HMAC-SHA256(SERVICE_AUTH_SECRET, canonical))
x-kotobuki-timestamp / x-kotobuki-nonce と共に送信
```

署名・Nonce検証は `workers/bff/src/index.ts` の `signedFetch` と対で実装。

## モジュール構成 (仕様書 §12 対応)

```
src/
  auth.rs        routes+handlers+services (認証フロー)
  content.rs     routes+handlers (コンテンツ処理)
  tokens.rs      services/token_service (JWT)
  totp.rs        services/totp_service
  security.rs    security (Argon2id / AES-GCM / URL検証 / 乱数)
  repo.rs        repositories (trait + Pg + Memory)
  jwt_auth.rs    middleware/jwt_auth (認可)
  service_auth.rs middleware/service_auth (HMAC)
  rate_limit.rs  middleware/rate_limit
  request_id.rs  middleware/request_id
  models.rs / schemas.rs / errors.rs / config.rs
tests/api_tests.rs  §15 統合テスト
```