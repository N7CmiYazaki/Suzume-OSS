# Suzume

Suzumeは、認証・ユーザー管理・権限制御のためのアプリです。

## 含まれる機能

- パスワード + TOTPログイン
- 初回TOTP登録、QRコード、リカバリーコード
- JWT / Refresh tokenセッション
- ユーザー作成、ロール変更、停止、デモ用パスワード再設定
- Administrator へのユーザー管理権限の個別付与・解除
- レスポンシブな管理コンソールと共通デザインUI
- Rust API、PostgreSQLマイグレーション、OpenAPI、Swagger UI

## 管理者と権限

Administrator はユーザー一覧を参照できます。「ユーザー管理」権限を持つ Administrator は、ユーザー作成・停止、ロール変更、他の Administrator への権限付与・解除もできます。ユーザー管理画面の「追加権限」列で対象者を設定します。デモアカウントと CLI で作成した初期管理者にはこの権限が付いています。

既存の PostgreSQL 環境では、新バージョンの起動前に `cargo run --manifest-path api/Cargo.toml -- migrate` を実行してください。旧 `admin` と旧 `super_admin` は Administrator に移行し、旧 `super_admin` にだけ「ユーザー管理」権限を引き継ぎます。Editor と Viewer は引き続き利用できます。

ブラウザのセッション保存キーが変わるため、更新後は再ログインしてください。TOTP の登録情報はそのまま利用できます。

## 起動

### 1. API

```sh
cd api
cp .env.example .env
# .env の JWT_SIGNING_KEY と TOTP_ENCRYPTION_KEY を32バイト以上に設定
cargo run
```

### 2. コンソール

別ターミナルで:

```sh
npm install
npm run dev
```

デモモードではAPIを起動せずに確認できます。既定アカウント:

- メール: `admin@example.com`
- パスワード: `dev-only-password-123`

実APIへ接続する場合は `.env` で `VITE_API_MODE=true` を設定します。開発時はViteが `localhost:8080` へAPIリクエストをプロキシします。

## 検証

```sh
npm run build
npm run test:api
```

OpenAPIからフロントエンド型を再生成する場合:

```sh
cargo run --manifest-path api/Cargo.toml -- openapi > api/openapi.json
npm run gen:types
```
