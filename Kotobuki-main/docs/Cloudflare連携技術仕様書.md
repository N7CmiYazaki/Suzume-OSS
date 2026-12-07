# Cloudflare 連携技術仕様書 — Kotobuki CMS × MIRAI JOURNAL

**版**: 1.0 ／ **日付**: 2026-11-15
**対象**: Blogsiteproject (MIRAI JOURNAL) と Kotobuki CMS の本番連携
**準拠**: heroku_rust_backend_specification.md v1.0 / 成果物⑦レイアウト仕様書 v1.0

---

## 1. 全体アーキテクチャ

```
[管理者ブラウザ]
   │ HTTPS
   ▼
[Cloudflare Access]            … 管理画面への入口制限 (IdP認証)
   │
   ▼
[Kotobuki CMS (React)]         … 管理UI (Cloudflare Pages で配信)
   │ /api/v1/* (Cookie: kb_session)
   ▼
[Workers BFF (kotobuki-bff)]   … トークン管理・CSRF・HMAC署名
   │ HTTPS + x-kotobuki-signature / timestamp / nonce
   ▼
[Heroku Rust API (Axum)]       … 認証・認可・サニタイズ・OpenAPI
   │
   └─ Heroku Postgres          … 認証情報・セッション・監査ログ

[Workers BFF] ──> [Cloudflare D1]   … 記事・CMS表示情報 (本文ブロック)
             ──> [Cloudflare R2]   … メディア原本・生成 site-data.js
             ──> [Cloudflare Pages]… 公開サイト (Blogsiteproject) 配信

[読者] ──> [Cloudflare Pages/R2] … 静的配信。Heroku には直接接続しない
```

**責務分離 (仕様書§1.4 / §21)**
| システム | 責務 |
|---|---|
| Cloudflare Access | 管理画面の入口制限 (アプリ認証とは別の防御層) |
| Kotobuki CMS (React) | 管理UI・編集体験 |
| Workers BFF | Cookie/トークン管理、CSRF、HMAC署名、D1/R2操作 |
| Heroku Rust API | Argon2id/TOTP認証、JWT、認可、Markdown→サニタイズHTML、OpenAPI、監査 |
| Heroku Postgres | 認証・セッション・リカバリー・監査 (機密データ) |
| Cloudflare D1 | 記事本文・メタ・CMS表示用ユーザー情報 |
| Cloudflare R2/Pages | 公開静的ファイルの保存・配信 |

## 2. 現状 (実装済み) と本番構成の差分

| 項目 | 現状 (デモ) | 本番 |
|---|---|---|
| CMSデータ保存 | ブラウザ localStorage | Cloudflare D1 (BFF経由) |
| 認証 | ローカル検証 (SHA-256) | Heroku API (Argon2id+TOTP) + BFF Cookie |
| 本文サニタイズ | ローカルレンダリング | Heroku API `/content/render` (ammonia) |
| 読者面への反映 | site-data.js 手動差し替え | BFF が site-data.js 生成→R2/Pages 自動配信 |
| メディア | Unsplash URL / ローカル生成 | R2 アップロード + 変換URL |
| プレビュー | 同一オリジンiframe + `window.__KOTOBUKI_SITE_DATA__` | 同左 (CMS配信ドメイン内) / トークン付き期限URL |

## 3. 連携方式

### 方式A: site-data.js 差し替え (現行・P0)

Blogsiteproject は `js/site-data.js` を唯一のコンテンツ源とする静的サイト。
CMS の「インポート/エクスポート → site-data.js 書出」で生成したファイルを差し替えてデプロイする。

```sh
# 1. CMSでエクスポート (記事ブロック・カテゴリ・著者・メディア・サイト設定を含む)
#    → site-data.js がダウンロードされる (ビルド番号付き)
# 2. Blogsiteproject に配置
cp site-data.js Blogsiteproject/js/site-data.js
# 3. デプロイ (wrangler.jsonc: assets.directory = ".")
cd Blogsiteproject && npx wrangler deploy
```

- 生成ファイルは `window.__CMS_RAW__` ブリッジ付き (CMSプレビューと同一形式)
- 公開サイトはブリッジを参照しない (`window.parent === window` のためフォールデータを使用)
- ロールバック: 旧版 site-data.js を再配置して再デプロイ (Git履歴から復元)

### 方式B: D1 + BFF 動的連携 (本番目標・P1)

#### 3.1 D1 スキーマ

```sql
-- posts: 記事本体 (ブロック配列はJSON TEXT)
CREATE TABLE posts (
  id TEXT PRIMARY KEY,            -- slug (不変)
  kind TEXT NOT NULL DEFAULT 'post',   -- post | page
  title TEXT NOT NULL,
  eyebrow TEXT DEFAULT '',
  excerpt TEXT DEFAULT '',
  body_blocks TEXT NOT NULL,      -- JSON: [{type:"p"|"h2"|"h3"|"list"|"quote"|"code"|"figure",...}]
  body_md TEXT,                   -- 編集用Markdown (往復変換)
  sanitized_html TEXT,            -- Heroku API が生成した検証済みHTML
  featured INTEGER DEFAULT 0,
  featured_rank INTEGER,
  category TEXT,                  -- terms.id
  tags TEXT DEFAULT '[]',         -- JSON配列
  locale TEXT DEFAULT 'ja',
  translation_of TEXT,
  bylines TEXT DEFAULT '[]',      -- JSON: byline id配列 (順序付き)
  status TEXT DEFAULT 'draft',    -- draft|in_review|approved|scheduled|live|archived
  published_at TEXT, scheduled_at TEXT, updated_at TEXT NOT NULL,
  views INTEGER DEFAULT 0,
  noindex INTEGER DEFAULT 0, canonical TEXT DEFAULT '',
  featured_media TEXT             -- media.id
);
CREATE TABLE terms (id TEXT PRIMARY KEY, kind TEXT, name TEXT, slug TEXT, parent_id TEXT, sort INTEGER, description TEXT);
CREATE TABLE bylines (id TEXT PRIMARY KEY, name TEXT, role TEXT, bio TEXT, image_url TEXT, image_alt TEXT);
CREATE TABLE media (id TEXT PRIMARY KEY, name TEXT, alt TEXT, credit TEXT, r2_key TEXT, url TEXT, created_at TEXT);
CREATE TABLE site_config (key TEXT PRIMARY KEY, value TEXT);  -- name/tagline/nav/copyright/featuredOrder
CREATE TABLE builds (no INTEGER PRIMARY KEY, created_at TEXT, note TEXT, site_data_key TEXT);
-- CMS表示用ユーザー (認証情報はHeroku Postgres。UUIDを共通キーとする §9.1)
CREATE TABLE cms_users (id TEXT PRIMARY KEY, email TEXT, display_name TEXT, role TEXT, locales TEXT, categories TEXT, status TEXT);
```

#### 3.2 BFF API ルーティング (Workers)

| パス | 処理 |
|---|---|
| `POST /api/v1/auth/*` | HerokuへHMAC署名付き転送。トークン発行レスポンスはKVに保管しCookieのみ返す |
| `GET/POST /api/v1/content/*` | Herokuへ転送 (validate/render/sanitize/preview) |
| `GET /cms/posts` 等 | D1を直接読む (セッション必須・ロール検証) |
| `POST /cms/posts` | ①Heroku `/content/validate`+`/content/render` で検証・サニタイズ → ②D1保存 → ③監査 |
| `POST /cms/publish` | ①D1からlive記事を取得 → ②site-data.js生成 → ③R2配置 → ④Pages再デプロイ/キャッシュパージ → ⑤builds記録 |
| `POST /cms/media` | R2アップロード → mediaテーブル登録 → 変換URL返却 |

**重要**: 記事本文は必ず Heroku API のサニタイズを経てから保存する (仕様書§6.1)。
D1の `sanitized_html` 以外の本文を公開HTMLとして使用しない。

#### 3.3 公開パイプシーケンス

```
編集 → 自動保存(D1 draft) → [公開]
  → BFF: Heroku /content/render (サニタイズ)
  → BFF: D1 status=live 更新
  → BFF: site-data.js 生成 (live記事 + terms + bylines + media + site_config)
  → BFF: R2 へ配置 (builds/<no>/site-data.js)
  → BFF: Pages デプロイ (または R2 直接配信 + キャッシュパージ)
  → 読者: 新版 site-data.js を取得 (エッジキャッシュ TTL / バージョンURL)
```

- キャッシュ: site-data.js はビルド番号付きURL (`/data/<no>/site-data.js`) で配信し、
  index.html の参照のみ書き換える (長期キャッシュ + 原子的切替)
- 予約公開: scheduled_at を Cron Triggers が毎分チェック → 公開パイプ実行

### 方式C: メディア R2 連携 (P2)

```
CMSアップロード → BFF → R2 (原本: media/<id>/<name>.<ext>)
変換URL: https://media.example.jp/media/<id>/<name>?w=1200&f=webp
  → Cloudflare Image Resizing (または Workers 変換) で w/f 参数を処理
srcset: w=480/800/1200/1600 を生成 (Blogsiteproject components.js srcset() と互換)
```

- 画像は記事主題と一致する素材のみ・alt必須 (Blogsiteproject AGENTS.md §8)
- 許可ホスト: 自前R2 + images.unsplash.com (移行期間)

## 4. 認証・セキュリティ連携

### 4.1 Cloudflare Access 設定

1. Zero Trust → Access → Applications → Add (Self-hosted)
2. Application domain: `cms.example.jp` (CMS配信ドメイン)
3. Policy: Allow / Include: Emails ending in `@mirai-journal.jp` (またはIdPグループ)
4. Session duration: 24h 目安
5. **Access認証とアプリ認証 (Heroku) は多層防御として併用** (§20-8)

### 4.2 BFF Cookie / CSRF (§4.7)

- `kb_session`: HttpOnly / Secure / SameSite=Strict / Path=/ (セッションIDのみ)
- `kb_csrf`: Secure / SameSite=Strict (JS可読) + `X-CSRF-Token` ヘッダで double-submit
- トークン (JWT/Refresh) は KV `SESSIONS` にサーバー側保管。ブラウザに非公開
- Refresh ローテーションは BFF が自動実行。再利用検知時は全セッション失効

### 4.3 サービス間認証 (§5.2)

```
canonical = "{METHOD}\n{path+query}\n{timestamp}\n{nonce}\n{sha256hex(body)}"
x-kotobuki-signature = hex(HMAC-SHA256(SERVICE_AUTH_SECRET, canonical))
```
- 時刻許容 ±300秒 / Nonce は Heroku Postgres に永続化しリプレイ拒否
- 秘密鍵は Workers Secret と Heroku Config Vars に別々に保管 (ブラウザ非配置)
- ローテーション: 新旧2鍵を許容する猶予期間を設けて切替 (§5.2)

### 4.4 秘密情報一覧

| 変数 | 保管先 |
|---|---|
| SERVICE_AUTH_SECRET | Workers Secret + Heroku Config Vars (同一値) |
| JWT_SIGNING_KEY | Heroku Config Vars のみ |
| TOTP_ENCRYPTION_KEY | Heroku Config Vars のみ (32bytes/hex64) |
| DATABASE_URL | Heroku Config Vars (Postgres) |
| CLOUDFLARE_API_TOKEN / ACCOUNT_ID | Workers Secret (Pages/R2/D1操作) |

## 5. Cloudflare セットアップ手順

```sh
# 1. D1
wrangler d1 create kotobuki-cms
wrangler d1 execute kotobuki-cms --file=./schema.sql   # §3.1

# 2. R2
wrangler r2 bucket create kotobuki-media
wrangler r2 bucket create kotobuki-publish

# 3. KV (BFFセッション)
wrangler kv namespace create SESSIONS

# 4. BFF デプロイ
cd workers/bff
wrangler secret put SERVICE_AUTH_SECRET
wrangler deploy

# 5. CMS ビルド (BFF URL を指定)
VITE_BFF_URL=https://kotobuki-bff.<account>.workers.dev npm run build
# dist/ を Cloudflare Pages へ (cms.example.jp)

# 6. 公開サイト (Blogsiteproject)
cd Blogsiteproject && npx wrangler deploy   # blog.example.jp

# 7. Heroku (API)
heroku create kotobuki-api
heroku addons:create heroku-postgresql:essential-0
heroku config:set APP_ENV=production SERVICE_AUTH_SECRET=... JWT_SIGNING_KEY=... TOTP_ENCRYPTION_KEY=...
git push heroku main   # release: migrate → web: server

# 8. Cloudflare Access (§4.1) を cms.example.jp に適用
```

### wrangler.jsonc (BFF) 追記バインディング

```jsonc
{
  "d1_databases": [{ "binding": "DB", "database_name": "kotobuki-cms", "database_id": "<ID>" }],
  "r2_buckets": [
    { "binding": "MEDIA", "bucket_name": "kotobuki-media" },
    { "binding": "PUBLISH", "bucket_name": "kotobuki-publish" }
  ],
  "triggers": { "crons": ["* * * * *"] }   // 予約公開チェック
}
```

## 6. データモデル対応表

| CMS (Post) | site-data.js (article) | D1 (posts) |
|---|---|---|
| id / slug | id | id |
| title / excerpt | title / excerpt | title / excerpt |
| body (Markdown) | content[] (ブロック) | body_md + body_blocks |
| — (サニタイズ結果) | — (公開はブロックから描画) | sanitized_html |
| featured + featuredOrder | featured (配列順) | featured + featured_rank |
| category (term id) | category | category |
| bylines[] (id配列) | author (先頭1名) | bylines (JSON) |
| featuredId | image / imageAlt | featured_media → media.url/alt |
| publishedAt | date (YYYY.MM.DD) | published_at (ISO) |
| status=live のみ出力 | 全件出力 | status フィルタ |

ブロック形式: `p / h2 / h3 / h4 / list{order,items} / quote{text,cite} / code{lang,code} / figure{image,alt,caption}`
インラインは `**強調**` と `` `code` `` のみ (Blogsiteproject components.js inline() 準拠)。

## 7. 運用

- **ロールバック**: builds テーブルの旧 site-data.js を R2 から再配置 → 参照切替 (発番戻し)
- **監視**: Heroku アプリログ + Workers Analytics + Access ログ。公開ジョブ失敗は Flashbar/通知へ
- **障害時**: DB接続失敗→認証拒否 (fail-closed) / 署名検証失敗→拒否 / 外部障害→503 (§14.3)
- **プレビュー**: 下書きはトークン付き期限URL (`?preview_token=…&expires=24h`)。公開キャッシュを経由しない
- **多言語**: パスロケール (/ja/, /en/) + hreflang。翻訳ギャップは Overview ウィジェットで可視化

## 8. フェーズ計画

| Phase | 内容 | 状態 |
|---|---|---|
| P0 | site-data.js 差し替え連携 (方式A) + CMSプレビューブリッジ | **実装済み** |
| P1 | D1 + BFF 動的連携 (方式B) / Access / 予約公開 / 自動配信 | 設計完了・実装対象 |
| P2 | R2 メディア (方式C) / 画像変換 / SEO lint 自動実行 | 設計完了・実装対象 |

## 9. 受け入れ基準 (連携)

- [ ] CMSで編集→公開した記事が読者面に反映される (方式A/Bいずれか)
- [ ] 本文に `<script>` / `javascript:` URL を投入しても公開HTMLに含まれない (Herokuサニタイズ経由)
- [ ] 未認証で `/cms/*` ・ `/api/v1/*` にアクセスできない (Access + BFF + Heroku の3層)
- [ ] リプレイ署名・期限切れタイムスタンプが拒否される
- [ ] ロールバックで旧版サイトに復元できる
- [ ] 予約公開が Cron で実行される
- [ ] メディア alt 未設定が lint で警告される