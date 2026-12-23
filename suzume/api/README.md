# Suzume API

Suzumeの認証・ユーザー・権限管理APIです。

## 提供機能

- Argon2idによるパスワード認証
- TOTP登録・検証
- WebAuthn Passkeyの複数登録・削除・認証
- 短命JWTとRefresh tokenローテーション
- ログイン中端末の一覧、セッション停止、全セッション失効
- 管理者による本人確認つきアカウント復旧
- 認証情報変更の通知と復旧操作の詳細監査記録
- `administrator / editor / viewer` のロールと、Administrator への個別権限付与
- ユーザー一覧、作成、ロール変更、停止
- PostgreSQL永続化と開発用インメモリ実装
- `/openapi.json` と開発時Swagger UI

## ローカル実行

`suzume init` で展開した場合は、開発用の `.env` が生成されています。リポジトリのチェックアウトから実行する場合は、先にリポジトリのルートで `./setup-local-env.sh` を実行してください。

この README がある API ディレクトリで実行します。

```sh
cargo run --locked
```

開発時に `DATABASE_URL` を省略すると再起動のたびに全データが消えます。永続化には PostgreSQL を設定して `cargo run -- migrate` を実行します。

ユーザーが 0 件かつ `SUZUME_SETUP_KEY` が 32 文字以上のときだけ、管理画面から初期管理者を作成できます。キーは `openssl rand -hex 32` で生成し、API 側だけに設定してください。永続化した環境では初期設定後にキーを削除して再起動できます。CLI の `create-admin` も全ユーザーが 0 件の場合に限定されます。

本番では `DATABASE_URL` が必須です。

```sh
cargo test
cargo run -- migrate
cargo run -- openapi > openapi.json
cargo run -- create-admin
```

`create-admin` では `ADMIN_EMAIL` と `ADMIN_PASSWORD` を指定します。

## セッション情報

アクセストークンは短命 JWT、リフレッシュトークンはランダム値として発行します。DB の `sessions` テーブルにはリフレッシュトークンの SHA-256 ハッシュだけを保存し、平文は保持しません。User-Agent 全文や IP アドレスは保存せず、画面表示用の OS・ブラウザー名と最終更新日時だけを記録します。

ローテーション後の旧セッションは失効状態として有効期限まで保持するため、リフレッシュトークン再利用を検出できます。`GET /api/v1/auth/sessions` は失効済み・期限切れを除いた現在の端末一覧を返し、`POST /api/v1/auth/logout-all` ですべての端末のセッションを失効させます。

## Passkey とアカウント復旧

Passkey の RP ID と管理画面 origin は `WEBAUTHN_RP_ID`、`WEBAUTHN_RP_ORIGIN` で指定します。ローカル開発の既定値は `localhost` と `http://localhost:5173` です。

利用者は認証済み状態で複数の Passkey を登録・削除できます。復旧申請はログイン不要で受け付け、`manage_users` 権限を持つ別の Administrator が本人確認方法と判断根拠を記録してから承認します。承認時に発行された15分有効・一度限りのトークンで新しいパスワードを設定すると、既存セッション、TOTP、Passkeyをすべて失効させます。

## 権限の付与・拡張

`PUT /api/v1/auth/users/{id}` の `permissions` に `["manage_users"]` を渡すと、対象の Administrator にユーザー管理権限を付与できます。`[]` を渡すと解除し、省略時は既存の権限を維持します。Administrator 以外にロールを変更すると追加権限が解除されます。

操作を追加する場合は `models::Permission` と保存用の文字列を定義し、対象の API で `require_permission` を呼び出します。OpenAPI からフロントエンド型を再生成し、`PERMISSION_LABEL` に表示名を追加するとユーザー管理画面から付与できます。
