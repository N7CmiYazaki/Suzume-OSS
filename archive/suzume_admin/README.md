# Suzume Admin

アーカイブ済み。互換性確認専用で、保守・セキュリティ更新の対象外です。現行版は [Suzume](../../suzume/README.md) を参照してください。

Kotobukiの管理基盤をCMSから分離した、再利用可能な認証・ユーザー・権限制御アプリです。

## 含まれる機能

- パスワード + TOTPログイン
- 初回TOTP登録、QRコード
- JWT / Refresh tokenセッション
- ユーザー作成、ロール変更、停止、デモ用パスワード再設定
- `super_admin / admin / editor / viewer` の権限マトリクス
- レスポンシブな管理コンソールと共通デザインUI
- Rust API、PostgreSQLマイグレーション、OpenAPI、Swagger UI

記事、ブログ、メディアなどKotobuki固有のCMS機能は含みません。

## 起動

### 1. API

```sh
../setup-local-env.sh
cd api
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

実APIへ接続する場合は `.env` で `VITE_API_MODE=true` を設定します。開発時はViteが `localhost:8084` へAPIリクエストをプロキシします。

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
