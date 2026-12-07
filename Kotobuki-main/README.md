# Kotobuki

Kotobuki is a Japanese-first CMS console with an Axum content-processing API.

## システムアーキテクチャ (heroku_rust_backend_specification.md v1.0 準拠)

```
[管理者] → [Cloudflare Access] → [React CMS / Cloudflare Workers BFF]
                                        |  HTTPS + HMACサービス間認証 (§5.2)
                                        v
                                 [Heroku Rust API (Axum)]
                                   ├ 認証: Argon2id + TOTP + リカバリーコード (§4)
                                   ├ JWT 10分 / Refresh 7日ローテーション (§4.6)
                                   ├ コンテンツ: pulldown-cmark + ammonia (§6)
                                   ├ OpenAPI (utoipa) → TS型自動生成 (§17)
                                   └ Heroku Postgres (認証・セッション・監査)
                                       
   Workers BFF ──> Cloudflare D1 (記事・CMS情報) / R2・Pages (公開静的ファイル)
   公開サイト (Blogsiteproject) は Heroku に直接接続しない (§1.1)
```

- **api/** — Heroku Rust API 本体。認証12エンドポイント + コンテンツ4エンドポイント + health/ready/openapi。`cargo test` で §15 のテスト (認証フロー/TOTP/リカバリー再利用拒否/ローテーション/サニタイズ/HMACリプレイ拒否/レート制限) を実行。
- **workers/bff/** — Cloudflare Workers BFF。HttpOnly/Secure/SameSite=Strict Cookie、CSRF double-submit、KVトークン保管、HMAC署名。秘密鍵はブラウザに非公開。
- **src/api/client.ts** — OpenAPI由来の型 (`src/generated/api-types.ts`) を使うAPIクライアント。`VITE_BFF_URL` 設定で本番フロー、未設定でデモモード。
- **認証UI** — メールアドレス (またはユーザー名) + パスワードでログイン。ロールはアカウントに固定され、ログイン時に選択しない。ローカル認証 (API未接続時) の初期アカウント: `editors` / `sasaki` / `kobayashi` / `emma` (メールローカル部・メールアドレス・ユーザー名いずれも可)、初期パスワード `mirai-2026`。5回失敗で60秒ロック (§5.3)。API接続時はパスワード → TOTP (未登録時は otpauth URI による初期登録 → リカバリーコード一度だけ表示) → セッション。ロールは `super_admin / admin / editor / viewer` (§10.1) で、viewer は読み取り専用・editor は管理機能不可をUIでも強制。
- **新規ユーザー登録** — 「ユーザーとロール」画面の「新規ユーザー登録」(admin以上) で名前・メール・ロール・初期パスワード (12文字以上) を登録すると、そのアカウントで即ログイン可能。パスワード再発行も同画面から (admin以上)。本番は `POST /api/v1/auth/users` (super_admin) がArgon2idハッシュでHeroku Postgresに登録し、初回ログイン時に2FA登録を要求 (§11.3)。
- **コンテンツ処理** — 保存時に API モードでは `POST /content/render` でサニタイズ済みHTMLを取得して保持 (`sanitizedHtml`)。デモモードはローカルレンダリング (エディタにパイプライン状態を表示)。

## コンソールレイアウト

The admin console layout follows **成果物⑦「自作CMSレイアウト提案仕様書」v1.0**:

- **§6.0 系譜選択** — AWS系シェル骨格 (左ナビ常駐 280px / docked・flyout) + Azure系コマンド語法 (command bar・ロール×スコープ) + GCP系ボトムドロア (プレビュー / 公開ジョブログ / 一括CLI)
- **§6.1 シェル** — 56pxトップバー (site / locale / env スコープピッカー・⌘Kコマンドパレット・通知ベル・ヘルプ・アカウント)、Favorites / Recents 付き左ナビ、パンくず、Flashbar (sticky通知スタック)、密度切替 (48px / 36px)、文脈ヘルプパネル
- **§6.2 画面 A–L** — Overviewウィジェット / Posts・Pages 3ペイン (Saved Views・Property Filter・詳細split・URL完全同期) / Editor / Media / Taxonomy / FrontComposer / Menus / Redirects / Comments / Users・Roles / Theme・Tokens / Import・Export / Activity / Lint
- **§6.4 エディタ** — コマンドバー (Save draft / Schedule / Publish)、左アウトラインrail、760pxキャンバス、右rail (featured / カテゴリ / アイキャッチ / 抜粋 / バイライン / SEO)、自動保存 + リビジョンdiff / ロールバック、ボトムドロア内の実サイトライブプレビュー (390 / 768 / 1280)
- **§5.4 トークン** — コンソールは `src/tokens.css`、読者面は MIRAI JOURNAL の `styles.css :root` をTheme画面から編集し、プレビューiframeへ即時注入。CSSとして書き出し可能

## MIRAI JOURNAL (Blogsiteproject) 連携

管理対象の実サイト **MIRAI JOURNAL** を `public/blog/` に同梱しています。

- **実サイトプレビュー**: `public/blog/` の実ファイル (index / article / category / members / privacy / terms) を同一オリジンiframeで描画。CMSが `window.__KOTOBUKI_SITE_DATA__` に生成したデータを `js/site-data.js` のCMSブリッジが同期取得するため、**プレビューは実サイトそのもの** (ナビゲーション・検索・TOC・関連記事・コードコピーも実動作)。編集は自動保存後にプレビューへ反映されます。
- **コンテンツモデル**: 記事9件・カテゴリ4 (テクノロジー/デザイン/プロジェクト/アイデア) ・著者7・メディア14は実サイトの `js/site-data.js` 由来。本文はブロック配列 (p/h2/h3/list/quote/code/figure) ↔ Markdown を相互変換 (`src/blog.ts`)。
- **エクスポート**: 「インポート / エクスポート」画面の **site-data.js 書出** で、Blogsiteproject にそのまま差し替え可能なファイルを生成 (ビルド番号付き)。
- **インポート**: 実サイトの `js/site-data.js` を貼り付け / ファイル読込 → dry-run差分レポート → 同期 (記事・カテゴリ・著者・メディア・サイト設定を全置換、固定ページは保持、Undo可能)。
- **トップページ組立**: FrontComposer で featured の順序をドラッグ管理 (1件目=ヒーロー、2〜3件目=今週の特集)。サイト名・タグライン・著作権も編集可能。
- **公開**: `npm run build` 後、`dist/blog/` が実サイト配信用ファイル群。site-data.js を差し替えて `wrangler deploy` (Blogsiteproject側) で配信します。

## Admin console

```sh
npm install
npm run dev
```

The console stores content in the browser's local storage so it can be explored
without external services. Article CRUD, search / property filters, saved views,
bulk actions with undo, revisions, scheduling, media library, taxonomy merge,
front-page composition, comments workflow, role × scope matrix, theme tokens,
Markdown / WXR / EmDash import (dry-run) and export are all live.

Shortcuts: `⌘K` command palette (`/posts` `/media` … で種別フォーカス), `⌘S` save,
`Esc` close panels.

On Heroku, the Node build runs `npm run build` and `npm start` serves the
generated console on the assigned `PORT`.

## Rust API

The API source is in [`api/`](./api). It renders Markdown, sanitizes generated
HTML, validates content, and publishes an OpenAPI document. It follows the
Heroku Rust API specification; database-backed authentication and Cloudflare
Workers/D1 integration are separate deployment steps and are not enabled by
the local console yet.

## Stack

- React, TypeScript, Vite (console + reader preview)
- Rust, Axum, Tokio, utoipa, pulldown-cmark, ammonia (API)

## Source map

```
api/                Heroku Rust API (Axum / SQLx / utoipa) + migrations + tests
workers/bff/        Cloudflare Workers BFF (HMAC署名 / Cookie / CSRF / KV)
scripts/            gen-api-types.mjs (OpenAPI → TS型)
public/blog/        MIRAI JOURNAL 実サイト (Blogsiteproject 同梱 + CMSブリッジ)
src/
  tokens.css        コンソールのデザイントークン (light/dark)
  styles.css        シェル + 共通プリミティブ
  screens.css       画面A–L + ログイン/2FA
  reader.css        プレビュー枠 + 詳細ペイン本文
  blog.ts           ブロック↔Markdown変換 / site-data.js 生成・解析 / トークンCSS
  mirai-data.ts     実サイト原始コンテンツ (自動生成)
  api/client.ts     Heroku API クライアント (OpenAPI型準拠)
  generated/        api-types.ts (自動生成・手動編集禁止)
  store.tsx         状態・URLルーター・永続化・認証・プレビュー注入
  data.ts           MIRAIシード + 生成アート + /media/{id}/ 変換URL解決
  shell/            TopBar / SideNav / Palette / Panels / BottomDrawer
  screens/          Overview / Posts / Editor / Media / Taxonomy / Front /
                    Menus / Comments / Users / Theme / Tools / Login
  reader/           実サイトiframeプレビュー (BlogPreview / ReaderOverlay)
```