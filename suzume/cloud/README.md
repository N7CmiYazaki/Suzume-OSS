# Suzume コンソールを Workers に単独配備する

対象は suzume.n7create.net です。専用 Worker `suzume-console` が管理画面と /api/v1/auth/ を配信します。認証・ユーザー・監査ログは新しい専用 D1 に保存します。既存の PostgreSQL 版とアカウントを同期しません。ログインはパスワードと TOTP、セッションは 1 時間です。Rust 用の独自 API やプラグインは自動移植されません。

## ローカル検証

Node.js 24、Bash を使い、このディレクトリで実行します。

```sh
npm ci --prefix ..
npm ci
npm run build
(cd .. && npx playwright install chromium)
npm test
npx cf deploy --dry-run
```

テストは一時 D1 とランダム鍵を使います。ブラウザーで初回登録、TOTP、ロール、招待、監査ログ、プロフィールを検査します。公開デモは従来の GitHub Pages ビルドに残ります。

## 初回配備

1. `npx cf auth login` 後に `npx cf d1 create --name suzume-console` を一度だけ実行します。返った UUID を専用の `SUZUME_D1_ID` に指定します。既存の他サービスの UUID を使わないでください。
2. 以下の手順で新規専用 DB に schema.sql を適用し、初回のみ別々の鍵を生成します。鍵は安全な保管先にも保存してください。ENCRYPTION_KEY を失うと既存ユーザーの TOTP を復号できません。

```sh
export SUZUME_D1_ID='専用D1のUUID'
npm run migrate
(umask 077; set -C; printf 'ENCRYPTION_KEY=%s\nSUZUME_SETUP_KEY=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env.production.local)
npm run deploy -- --secrets-file .env.production.local
```

3. Workers の発行 URL で SUZUME_SETUP_KEY を入力し、管理者と TOTP を登録します。メール招待には `export SUZUME_EMAIL=1` を指定し、同じ秘密設定ファイルに RESEND_API_KEY、MAIL_FROM、CONSOLE_URL（HTTPS の自サイト URL）を設定して再配備します。LOCAL_TEST は本番で指定しません。
4. 新しい Worker でログイン、ロール、招待、監査を確認した後にのみ、既存の GitHub Pages 公開デモを切り替えます。元の DNS 設定と Pages のカスタムドメイン設定を記録したうえで、Cloudflare の Domains & Routes に suzume.n7create.net を Custom Domain として登録します。同名の CNAME がある場合は切替時に競合を解消します。動作確認前に既存 CNAME を削除しないでください。
5. 更新時は同じ UUID と鍵を使います。ロールバックは直前の Worker に戻します。旧デモへ戻す際は Worker の Custom Domain を外し、元の CNAME と Pages 側の設定を復元します。

環境変数の設定ファイルは Git 管理対象外です。開発用鍵、テスト用データ、平文の秘密をリポジトリへ追加しないでください。

## 専用 SQLite Durable Object を使う場合

D1 の代わりに、この Worker のみがアクセスできる SQLite を使えます。D1 と SQLite の間でデータの自動移行は行いません。上の依存関係と Chromium をインストール後、次を実行します。

```sh
npm run build:sqlite
npm run test:sqlite
```

Workers API ではメインモジュールに `.cloudflare/sqlite/index.js`、静的ファイルに `../dist`、run_worker_first に `["/api/*"]` を指定します。初回のみ migrations に `{"new_tag":"v1","new_sqlite_classes":["SuzumeConsole"]}` を指定し、CONSOLE を同名クラス SuzumeConsole の durable_object_namespace としてバインドします。ENCRYPTION_KEY と SUZUME_SETUP_KEY は上記と同じ形式の Secret です。毎日 UTC 02:12 に Cron Trigger で期限切れデータを整理します。初回起動時にテーブルが作られます。再配備時も名前・バインディング・暗号鍵を保持してください。通常の npm run deploy は D1 用です。
