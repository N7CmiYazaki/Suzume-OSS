# Suzume

[UI 設計仕様書 v2.0](docs/suzume-ui-v2.0.md)

認証・TOTP・ユーザー管理・権限制御と共通 UI を備えた、管理アプリケーションの開発基盤です。

- [Suzume](./suzume/README.md) は現行版です。Administrator と個別権限を使います。
- [Suzume Admin](./suzume_admin/README.md) は比較や互換性確認用に同梱した旧版です。旧ロールと旧 API を使います。

## 管理アプリケーションを組み立てる

Suzume は認証、ユーザー、ロール、追加権限、共通ナビゲーションとフォームを提供します。業務データの保存やレコード単位の認可は、各アプリケーションの API で実装します。

[React コンソールの拡張手順](./suzume/README.md#独自画面を追加する) と、タスクを追加して完了にできる Planner サンプルを同梱しています。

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

## 独自ドメインを設定する

`suzume.n7create.net` を GitHub Pages に接続するため、`n7create.net` の DNS に次のレコードを登録します。

| 種類 | 名前 | 値 |
| --- | --- | --- |
| CNAME | `suzume` | `n7cmiyazaki.github.io` |

Cloudflare を使う場合は、証明書の発行中は **DNS only** にします。[GitHub の Pages 設定](https://github.com/N7CmiYazaki/Suzume-OSS/settings/pages) の **Custom domain** に `suzume.n7create.net` を登録し、DNS の確認と証明書の発行が完了したら **Enforce HTTPS** を有効にします。公開後は `https://suzume.n7create.net/` が現行版、`https://suzume.n7create.net/legacy/` が旧版です。Pages の公開ワークフローは、公開先 URL を使って両方の応答を確認します。

## npm でデモをインストールする

npm レジストリへの公開後は Node.js 22 以降で以下を実行できます。

```sh
npm install @mgtc.jp/suzume
npx suzume
```

ブラウザで `http://127.0.0.1:4173/` を開きます。公開前は、GitHub Actions の **Verify Suzume** が作る `suzume-npm` アーティファクトの `.tgz`、または `npm install git+https://github.com/N7CmiYazaki/Suzume-OSS.git` を使えます。

### API の言語を選ぶ

npm は入力待ちをせず、言語を指定しなければ従来どおりデモをインストールします。API プロジェクトは `npx suzume init` で新しいディレクトリに展開します。インストール時に選んだ言語がその環境での既定になります。

```sh
SUZUME_LANGUAGE=go npm install @mgtc.jp/suzume
npx suzume init my-api
```

PowerShell ではインストール前に `$env:SUZUME_LANGUAGE = "go"` を実行します。インストール済みの場合や npm のライフサイクルスクリプトを無効にしている場合は、`npx suzume init my-api --language go` と直接指定できます。

| 言語 | 指定値 | 展開される API |
| --- | --- | --- |
| Rust | `rust`（既定） | 現行 API のソース、DB マイグレーション、開発用設定 |
| C++ | `cpp` または `c++` | C++17・CMake のテンプレート |
| Go | `go` | Go 標準ライブラリのテンプレート |
| JavaScript | `js` | Node.js のテンプレート |
| TypeScript | `ts` | Node.js のテンプレート |

C++・Go・JS/TS のテンプレートは、選んだ1言語で `/health` と `/ready` を提供します。認証・TOTP・ユーザー管理まで備えた管理コンソールの API には Rust を選んでください。ブラウザーのデモは共通で、`npx suzume` で起動します。コンパイラと各ランタイムが必要になるのは、生成した API を起動するときです。

### npm に公開する

初回公開には npm の `@mgtc.jp` スコープでパッケージを公開する権限が必要です。GitHub Actions を使用する場合は、公開権限と CI での公開に必要な 2FA バイパス設定を持つ npm の granular access token を発行し、リポジトリの **Settings → Secrets and variables → Actions** に `NPM_TOKEN` として登録します。**Actions → Publish Suzume to npm → Run workflow** を `main` で実行すると、公開後にパッケージをレジストリからインストールして確認します。手元の認証済み npm CLI を使う場合は、リポジトリのルートで `npm ci` と `npm publish --access public` を実行できます。

初回公開後は、npm のパッケージ設定で GitHub Actions を Trusted Publisher に追加できます。リポジトリに `N7CmiYazaki/Suzume-OSS`、ワークフローに `publish-npm.yml` を指定し、登録後に `NPM_TOKEN` を削除すると OIDC で公開します。次の公開前にはルートの `package.json` と `package-lock.json` のバージョンを更新してください。

## API の起動確認

`cargo run` のログに `Suzume API listening` が表示されたら、別のターミナルから確認します。

```sh
curl --fail http://127.0.0.1:8080/health
curl --fail http://127.0.0.1:8080/ready
```

それぞれ `{"status":"ok"}` と `{"status":"ready"}` が返ります。開発環境で `DATABASE_URL` を設定していない場合はメモリに保存するため、API を停止するとデータが消えます。**Verify Suzume** は Actions 上で API を起動し、これらの応答と OpenAPI を `curl` で確認します。

## アイコン

管理コンソールは [Fluent UI System Icons](https://iconify.design/icon-sets/fluent/)（Microsoft、[MIT](https://github.com/microsoft/fluentui-system-icons/blob/main/LICENSE)）を使用します。操作と状態は 16px の Regular、ナビゲーションは 20px の Regular です。
