# Suzume

Suzume は、社内ツールや業務アプリケーション向けの Web 管理コンソール基盤です。React の管理画面と Rust の認証・ユーザー管理 API を組み合わせて、業務に合わせた画面や API を追加できます。

[管理コンソール](https://suzume.n7create.net/) · [npm パッケージ](https://www.npmjs.com/package/@mgtc.jp/suzume) · [GitHub リポジトリ](https://github.com/N7CmiYazaki/Suzume-OSS)
[Cloudflare Workers と専用 SQLite または D1 で使用する](suzume/cloud/README.md)


## 主な機能

- **認証とセッション管理** — パスワードと TOTP による二要素認証、初回登録用 QR コード、セッション失効。
- **ユーザーと権限の管理** — アカウントの作成と停止、Administrator・Editor・Viewer のロール、Administrator へのユーザー管理権限の個別付与。
- **管理コンソール** — ダッシュボード、ユーザー一覧と詳細ドロワー、画面・ユーザー・現在のタブの操作履歴を対象にした横断検索。
- **開発向け API** — Rust API、PostgreSQL マイグレーション、OpenAPI。開発時はインメモリでも起動できます。

業務データの保存と、そのデータに対するアクセス制御は、追加する業務 API で実装します。

## Docker Compose で開発を始める（次版）

Node.js 22 以降と Docker Compose v2 が必要です。この変更を含むパッケージで利用できます。

```sh
npm install @mgtc.jp/suzume
npx suzume setup
npx suzume dev
```

公開前のソースではルートで `npm ci --ignore-scripts` を実行し、`node bin/suzume.mjs setup` と `node bin/suzume.mjs dev` を使います。セットアップは新しい `suzume-app/` に鍵と設定を生成し、PostgreSQL への接続とマイグレーションを確認します。初回ビルドには時間がかかります。既存の設定で再試行できます。`setup --config-only` は生成と設定検証のみを行います。

既定の URL は http://127.0.0.1:5173/ です。初回キーは `suzume-app/api/.env` の `SUZUME_SETUP_KEY` を参照してください。Ctrl+C で停止し、再開時は同じディレクトリから dev を実行します。データは Compose ボリュームに保持されます。

PostgreSQL 版にはカスタムロール、監査ログ、期限付き招待、セッションと認証推移の集計、プロフィール、プラグイン SDK があります。[運用と拡張](docs/operations.md) ・ [移行ガイド](docs/migration.md) ・ [セキュリティ](SECURITY.md) ・ [開発への参加](CONTRIBUTING.md)

## セットアップ

この手順は本リポジトリの最新版向けです。既存の環境では API と管理画面を一緒に更新してください。ブラウザーに保存された旧デモのユーザーやパスワードは引き継ぎません。

1. [ソースから開発する](#ソースから開発する) の手順で Rust API と管理画面を起動します。
2. 初回は API ディレクトリの `.env` から `SUZUME_SETUP_KEY` を確認し、画面でキー、メールアドレス、12〜256 文字のパスワードを入力します。管理者には「ユーザー管理」権限が付きます。
3. 認証アプリで QR コードを読み取り、6 桁のコードを入力します。登録が完了するとコンソールが開きます。中断した場合は作成済みのアカウントでログインします。

**認証方式の変更**　復旧コードによるログインは廃止しました。発行済みのコードも利用できません。更新前に認証アプリが使えることを確認してください。端末を紛失した場合は運用管理者に連絡してください。旧 API が稼働している間は以前の認証経路が残るため、管理画面と API を一緒に更新し、旧 API を停止してください。既存セッションはこの変更では失効しません。

既存のユーザーがいる場合はログイン画面を表示します。既存の `.env` にキーがなく初期設定が必要な場合は、`openssl rand -hex 32` で生成した値を `SUZUME_SETUP_KEY` に設定し、API を再起動してください。キーをフロントエンドの環境変数や Git に保存しないでください。

[公開デモ](https://suzume.n7create.net/) は GitHub Pages 専用のビルドです。`admin@example.com` が Administrator として登録され、ログイン済みの状態で開きます。データはタブのメモリ内だけにあり、再読み込みで初期状態に戻ります。実在する個人情報は入力しないでください。

通常のビルドと npm 用のビルドには Rust API が必要です。公開デモ専用の `VITE_PUBLIC_DEMO=true` は実運用では設定しないでください。

## 管理画面と API をまとめて導入する

Node.js 22 以降で次を実行します。npm パッケージには、編集できる React ソース、共通コンポーネント、スタイル、型定義、開発設定、API ソースが含まれます。

```sh
npm install @mgtc.jp/suzume
npx suzume init my-app --project
cd my-app
npm ci
npm run dev
```

`my-app/` に管理画面と選んだ API を展開します。別ターミナルで `my-app/api` に移動し、`cargo run --locked` で Rust API を起動します。`npx suzume` で配信するビルド済み画面もローカルのポート 8080 を使用します。指定なしでは `api/` に Rust の認証・ユーザー管理 API を配置します。別の言語を選ぶ場合は `npx suzume init my-app --project --language go` のように指定してください。API の起動と接続手順は生成先の README に記載しています。

既存のプロジェクトへの導入では、展開先にまだ存在しないディレクトリを指定します。

### 既存の npm インストールを自動更新する

`0.2.0` をインストール済みのプロジェクトでは、`package.json` があるディレクトリで次を一度実行します。

```sh
npm pkg set 'scripts.suzume:latest=npm install @mgtc.jp/suzume@latest --prefer-online && suzume'
```

以降は `npm run suzume:latest` で起動します。実行時に npm の `latest` を確認し、必要に応じてインストール済みの Suzume とロックファイルを更新してからコンソールを起動します。すぐに更新だけ行う場合は `npm install @mgtc.jp/suzume@latest` を使います。展開済みのアプリは独立したソースとして管理し、新版を取り込む場合は別のディレクトリへ展開して必要な変更を反映します。

## API プロジェクトを作る

npm パッケージをインストールしたディレクトリで、展開先に新しいディレクトリ名を指定します。言語の既定値は Rust です。

```sh
npx suzume init my-api --language rust
```

| 言語 | `--language` | 展開する内容 |
| --- | --- | --- |
| Rust | `rust` | 認証・ユーザー管理 API、PostgreSQL マイグレーション、開発用設定 |
| C++ | `cpp` | C++17 と CMake の API テンプレート |
| Go | `go` | Go 標準ライブラリの API テンプレート |
| JavaScript | `js` | Node.js の API テンプレート |
| TypeScript | `ts` | Node.js の API テンプレート |

C++・Go・JavaScript・TypeScript のテンプレートは、`/health` と `/ready` を備えた業務 API の出発点です。管理コンソールの認証やユーザー管理に接続する場合は、Rust API を使います。起動方法は展開先の README を参照してください。

インストール時に既定の言語を指定する場合は、たとえば Bash や zsh で `SUZUME_LANGUAGE=go npm install @mgtc.jp/suzume` を実行します。PowerShell ではインストール前に `$env:SUZUME_LANGUAGE = "go"` を設定します。npm のインストールスクリプトが無効な環境でも、`npx suzume init my-api --language go` のように言語を直接指定できます。

## ソースから開発する

Node.js 22 以降、Rust ツールチェーン、環境変数の初期化に使う OpenSSL が必要です。リポジトリのルートから実行してください。

```sh
./setup-local-env.sh
cd suzume/api
cargo run --locked
```

別のターミナルでリポジトリのルートを開き、コンソールを起動します。Vite が API リクエストを `127.0.0.1:8080` に転送します。

```sh
cd suzume
npm ci
npm run dev
```

Vite が表示する URL を開き、初期管理者を作成して TOTP を登録します。既定の開発設定ではデータをメモリに保存します。PostgreSQL を使う場合のマイグレーションや初期管理者の作成手順は、API のドキュメントを参照してください。[Suzume API のドキュメント](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume/api/README.md)

## ドキュメント

- React コンソールに独自の画面を追加できます。Planner サンプルでフォームとナビゲーションの拡張方法を確認できます。[コンソール開発ガイド](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume/README.md#独自画面を追加する)
- レイアウト、配色、操作部品の設計基準を公開しています。[UI 設計仕様書 v2.0](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/docs/suzume-ui-v2.0.md)
- 互換性の確認には旧版の資料を参照してください。[Suzume Admin（旧版）](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/archive/suzume_admin/README.md)

## UI ライブラリ

Web 管理コンソールでは [Fluent UI React v9](https://www.npmjs.com/package/@fluentui/react-components) をテーマ、入力欄、ボタンなどに使用しています。ナビゲーションと通知バーには WinUI 3 の操作感を Web で再現するコミュニティ製の [React WinUI](https://www.npmjs.com/package/@evanpatchouli/react-winui) を採用しています。Windows App SDK のインストールは不要です。

## ライセンス

Suzume は [Apache License 2.0](./LICENSE) のもとで公開しています。商用利用・改変・再配布が可能です。再配布時はライセンス本文を同梱し、変更したファイルには変更した旨を明記してください。

第三者のライブラリやアイコンにはそれぞれのライセンスが適用されます。[UI ライブラリのライセンス](./suzume/public/UI-LICENSES.txt) もご確認ください。

管理コンソールのアイコンには Microsoft の Fluent UI System Icons を使用しています。[Fluent UI System Icons](https://iconify.design/icon-sets/fluent/) · [アイコンの MIT ライセンス](https://github.com/microsoft/fluentui-system-icons/blob/main/LICENSE)
