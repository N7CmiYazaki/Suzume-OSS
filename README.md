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

## GitHub Pages

- 現行版: https://n7cmiyazaki.github.io/Suzume-OSS/
- 旧版: https://n7cmiyazaki.github.io/Suzume-OSS/legacy/

Pages はブラウザ内で動くデモを公開します。開発用ログインは `admin@example.com` / `dev-only-password-123` です。Rust API は別のサーバーで実行できます。Pages の初回設定は GitHub の **Settings → Pages → Build and deployment → Source → GitHub Actions** です。

## npm でデモをインストールする

Node.js 22 以降で、任意の npm プロジェクトから実行します。

```sh
npm install git+https://github.com/N7CmiYazaki/Suzume-OSS.git
npx suzume
```

ブラウザで `http://127.0.0.1:4173/` を開きます。GitHub Actions の **Verify Suzume** が作る `suzume-npm` アーティファクトから取得した `.tgz` も `npm install ./suzume-oss-0.1.0.tgz` でインストールできます。

## API の起動確認

`cargo run` のログに `Suzume API listening` が表示されたら、別のターミナルから確認します。

```sh
curl --fail http://127.0.0.1:8080/health
curl --fail http://127.0.0.1:8080/ready
```

それぞれ `{"status":"ok"}` と `{"status":"ready"}` が返ります。開発環境で `DATABASE_URL` を設定していない場合はメモリに保存するため、API を停止するとデータが消えます。**Verify Suzume** は Actions 上で API を起動し、これらの応答と OpenAPI を `curl` で確認します。
