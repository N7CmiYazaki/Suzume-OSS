# Suzume

Suzumeは、認証・ユーザー管理・権限制御のためのアプリです。

## 含まれる機能

- パスワード + TOTPログイン
- 初回TOTP登録、QRコード、リカバリーコード
- JWT / Refresh tokenセッション
- ユーザー作成、ロール変更、停止、デモ用パスワード再設定
- Administrator へのユーザー管理権限の個別付与・解除
- レスポンシブな管理コンソールと共通デザインUI
- Rust API、PostgreSQLマイグレーション、OpenAPI、Swagger UI

## 管理者と権限

Administrator はユーザー一覧を参照できます。「ユーザー管理」権限を持つ Administrator は、ユーザー作成・停止、ロール変更、他の Administrator への権限付与・解除もできます。ユーザー管理画面の「追加権限」列で対象者を設定します。デモアカウントと CLI で作成した初期管理者にはこの権限が付いています。

既存の PostgreSQL 環境では、新バージョンの起動前に `cargo run --manifest-path api/Cargo.toml -- migrate` を実行してください。旧 `admin` と旧 `super_admin` は Administrator に移行し、旧 `super_admin` にだけ「ユーザー管理」権限を引き継ぎます。Editor と Viewer は引き続き利用できます。

ブラウザのセッション保存キーが変わるため、更新後は再ログインしてください。TOTP の登録情報はそのまま利用できます。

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

実APIへ接続する場合は `.env` で `VITE_API_MODE=true` を設定します。開発時はViteが `localhost:8080` へAPIリクエストをプロキシします。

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

## 独自画面を追加する

`src/App.tsx` の `ConsoleScreen` に画面 ID、表示名、アイコン、React コンポーネントを指定し、`src/main.tsx` の `<App screens={...} />` に渡します。画面 ID は小文字の英字で始まり、小文字の英数字とハイフンが使えます。ログイン後のナビゲーションと `#/<画面 ID>` に登録されます。

`isVisible` にログイン情報を受け取る関数を設定すると、対象者に限って画面が表示されます。業務 API はサーバー側でセッションと対象データへのアクセス権を確認してください。共通フォームは `src/components/ui.tsx`、API クライアントは `src/api/client.ts`、OpenAPI から生成した型は `src/generated/api-types.ts` にあります。

`src/examples/planner.tsx` は、共通フォームとシェルを使う追加画面の例です。`suzume/` で `VITE_PLANNER_EXAMPLE=true npm run dev` を実行するとデモモードで試せます。タスクはタブのセッション内に保存します。

## 配色を変える

共通の背景、文字、枠線、アクセントは `src/tokens.css` の CSS カスタムプロパティで指定します。ニュートラルを基調とするライト・ダークの両テーマで、主要ボタンや選択状態には `--pc-accent`、`--pc-accent-text`、`--pc-accent-soft` を使います。
