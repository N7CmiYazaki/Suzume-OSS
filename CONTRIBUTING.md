# 開発に参加する

Node.js 22 以上と stable Rust を使用します。変更は現行の `suzume/` に加え、互換性の影響とテスト結果を PR に記載してください。適用済みの SQL は編集せず、新しい番号のマイグレーションを追加します。

```sh
npm ci
cargo test --locked --manifest-path suzume/api/Cargo.toml
bash scripts/check-api.sh
```

## PostgreSQL とブラウザー

専用の使い捨て PostgreSQL 16 で、データベースを作成できるロールの `DATABASE_URL` を設定します。実データのある環境では実行しないでください。ブラウザーテストは未初期化の DB と SMTP 未設定の開発 API を使い、初回管理者を作成します。

```sh
export JWT_SIGNING_KEY=$(openssl rand -hex 32)
export TOTP_ENCRYPTION_KEY=$(openssl rand -hex 32)
export SUZUME_SETUP_KEY=$(openssl rand -hex 32)
cd suzume
cargo test --locked --manifest-path api/Cargo.toml console_operations -- --ignored
cargo run --locked --manifest-path api/Cargo.toml -- migrate
cargo run --locked --manifest-path api/Cargo.toml &
api_pid=$!
npx playwright install chromium
npm run test:e2e
kill "$api_pid"
```

キーボード操作、モバイル幅、明暗テーマでも確認してください。自動検査はプロフィール画面の WCAG 2.0・2.1 A/AA に対応する axe ルールを実行します。セキュリティに関する報告には [SECURITY.md](SECURITY.md) を参照してください。
