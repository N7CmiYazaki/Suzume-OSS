# Suzume

認証・TOTP・ユーザー管理・権限制御のためのアプリです。

- [Suzume](./suzume/README.md) は現行版です。Administrator と個別権限を使います。
- [Suzume Admin](./suzume_admin/README.md) は比較や互換性確認用に同梱した旧版です。旧ロールと旧 API を使います。

## ローカルで API を起動する

リポジトリのルートから実行します。

```sh
./setup-local-env.sh
cd suzume/api
cargo run
```

初期化スクリプトは両アプリの `api/.env` を作成し、アプリごとに異なる JWT 署名鍵と TOTP 暗号化鍵を生成します。既存の `.env` は上書きしません。既存ファイルで鍵が未設定の場合は、`openssl rand -hex 32` を鍵ごとに実行し、空欄に設定してください。鍵を設定済みの環境では、既存の TOTP 登録を使い続けるために同じ暗号化鍵を保持してください。

| アプリ | API の開発ポート | Vite の開発ポート |
| --- | ---: | ---: |
| Suzume | 8080 | 5173 |
| Suzume Admin | 8084 | 5174 |

旧版の API は `suzume_admin/api` から `cargo run` で起動します。コンソールは各アプリのディレクトリで `npm ci` を実行してから、現行版は `npm run dev -- --port 5173`、旧版は `npm run dev -- --port 5174` を実行します。API を使う場合は、各コンソールに `VITE_API_MODE=true` を設定してください。

PostgreSQL を使って両方を起動する場合は、アプリごとに専用のデータベースを用意してください。デプロイ先では環境変数の設定画面で `JWT_SIGNING_KEY` と `TOTP_ENCRYPTION_KEY` を設定します。
