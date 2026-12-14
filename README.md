# Suzume

Suzume は、社内ツールや業務アプリケーション向けの Web 管理コンソール基盤です。React の管理画面と Rust の認証・ユーザー管理 API を組み合わせて、業務に合わせた画面や API を追加できます。

[ブラウザーでデモを開く](https://suzume.n7create.net/) · [npm パッケージ](https://www.npmjs.com/package/@mgtc.jp/suzume) · [GitHub リポジトリ](https://github.com/N7CmiYazaki/Suzume-OSS)

## 主な機能

- **認証とセッション管理** — パスワードと TOTP による二要素認証、初回登録用 QR コード、リカバリーコード、セッション失効。
- **ユーザーと権限の管理** — アカウントの作成と停止、Administrator・Editor・Viewer のロール、Administrator へのユーザー管理権限の個別付与。
- **管理コンソール** — ダッシュボード、ユーザー一覧と詳細ドロワー、画面・ユーザー・現在のタブの操作履歴を対象にした横断検索。
- **開発向け API** — Rust API、PostgreSQL マイグレーション、OpenAPI。開発時はインメモリでも起動できます。

業務データの保存と、そのデータに対するアクセス制御は、追加する業務 API で実装します。

## まずデモを試す

[公開デモ](https://suzume.n7create.net/)はブラウザーだけで利用できます。デモ専用アカウントでログインしてください。

| 項目 | 値 |
| --- | --- |
| メールアドレス | `admin@example.com` |
| パスワード | `dev-only-password-123` |

手元で試す場合は、Node.js 22 以降の環境で次を実行し、`http://127.0.0.1:4173/` を開きます。同じデモ用アカウントでログインできます。

```sh
npm install @mgtc.jp/suzume
npx suzume
```

## 管理画面と API をまとめて導入する

Node.js 22 以降で次を実行します。npm パッケージには、編集できる React ソース、共通コンポーネント、スタイル、型定義、開発設定、API ソースが含まれます。

```sh
npm install @mgtc.jp/suzume
npx suzume init my-app --project
cd my-app
npm ci
npm run dev
```

`my-app/` に管理画面と選んだ API を展開します。指定なしでは `api/` に Rust の認証・ユーザー管理 API を配置します。別の言語を選ぶ場合は `npx suzume init my-app --project --language go` のように指定してください。API の起動と接続手順は生成先の README に記載しています。

既存のプロジェクトへの導入では、展開先にまだ存在しないディレクトリを指定します。

### 既存の npm インストールを自動更新する

`0.2.0` をインストール済みのプロジェクトでは、`package.json` があるディレクトリで次を一度実行します。

```sh
npm pkg set 'scripts.suzume:latest=npm install @mgtc.jp/suzume@latest --prefer-online && suzume'
```

以降は `npm run suzume:latest` で起動します。実行時に npm の `latest` を確認し、必要に応じてインストール済みの Suzume とロックファイルを更新してからデモを起動します。すぐに更新だけ行う場合は `npm install @mgtc.jp/suzume@latest` を使います。展開済みのアプリは独立したソースとして管理し、新版を取り込む場合は別のディレクトリへ展開して必要な変更を反映します。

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
VITE_API_MODE=true npm run dev
```

Vite が表示する URL を開き、開発用アカウントでログインして TOTP を登録します。既定の開発設定ではデータをメモリに保存します。PostgreSQL を使う場合のマイグレーションや初期管理者の作成手順は、API のドキュメントを参照してください。[Suzume API のドキュメント](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume/api/README.md)

## ドキュメント

- React コンソールに独自の画面を追加できます。Planner サンプルでフォームとナビゲーションの拡張方法を確認できます。[コンソール開発ガイド](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume/README.md#独自画面を追加する)
- レイアウト、配色、操作部品の設計基準を公開しています。[UI 設計仕様書 v2.0](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/docs/suzume-ui-v2.0.md)
- 互換性の確認には旧版の資料を参照してください。[Suzume Admin（旧版）](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume_admin/README.md)

## UI ライブラリ

Web 管理コンソールでは [Fluent UI React v9](https://www.npmjs.com/package/@fluentui/react-components) をテーマ、入力欄、ボタンなどに使用しています。ナビゲーションと通知バーには WinUI 3 の操作感を Web で再現するコミュニティ製の [React WinUI](https://www.npmjs.com/package/@evanpatchouli/react-winui) を採用しています。Windows App SDK のインストールは不要です。

管理コンソールのアイコンには Microsoft の Fluent UI System Icons を使用しています。[Fluent UI System Icons](https://iconify.design/icon-sets/fluent/) · [アイコンの MIT ライセンス](https://github.com/microsoft/fluentui-system-icons/blob/main/LICENSE)
