# Suzume API

Suzumeの認証・ユーザー・権限管理APIです。

## 提供機能

- Argon2idによるパスワード認証
- TOTP登録・検証、リカバリーコード
- 短命JWTとRefresh tokenローテーション
- セッション停止、全セッション失効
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

## 権限の付与・拡張

`PUT /api/v1/auth/users/{id}` の `permissions` に `["manage_users"]` を渡すと、対象の Administrator にユーザー管理権限を付与できます。`[]` を渡すと解除し、省略時は既存の権限を維持します。Administrator 以外にロールを変更すると追加権限が解除されます。

操作を追加する場合は `models::Permission` と保存用の文字列を定義し、対象の API で `require_permission` を呼び出します。OpenAPI からフロントエンド型を再生成し、`PERMISSION_LABEL` に表示名を追加するとユーザー管理画面から付与できます。
