# Suzume Admin API

Kotobukiから抽出した、CMS非依存の認証・ユーザー・権限管理APIです。

## 提供機能

- Argon2idによるパスワード認証
- TOTP登録・検証、リカバリーコード
- 短命JWTとRefresh tokenローテーション
- セッション停止、全セッション失効
- `super_admin / admin / editor / viewer` のRBAC
- ユーザー一覧、作成、ロール変更、停止
- PostgreSQL永続化と開発用インメモリ実装
- `/openapi.json` と開発時Swagger UI

## ローカル実行

```sh
cp .env.example .env
# JWT_SIGNING_KEY と TOTP_ENCRYPTION_KEY を設定
cargo run
```

`DATABASE_URL` が未設定の場合はインメモリDBと以下の開発管理者で起動します。

- `admin@example.com`
- `dev-only-password-123`

本番では `DATABASE_URL` が必須です。

```sh
cargo test
cargo run -- migrate
cargo run -- openapi > openapi.json
cargo run -- create-admin
```

`create-admin` では `ADMIN_EMAIL` と `ADMIN_PASSWORD` を指定します。
