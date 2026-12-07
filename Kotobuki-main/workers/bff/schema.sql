-- Kotobuki CMS D1 スキーマ (仕様書 docs/Cloudflare連携技術仕様書.md §3.1 を正式ファイル化)
-- ゲート5で D1 kotobuki-cms に適用する。posts.body_blocks は JSON TEXT。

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
  featured_media TEXT,            -- media.id
  origin TEXT DEFAULT ''          -- 由来 ('notion' = Notion同期で作成)
);
CREATE TABLE terms (id TEXT PRIMARY KEY, kind TEXT, name TEXT, slug TEXT, parent_id TEXT, sort INTEGER, description TEXT);
CREATE TABLE bylines (id TEXT PRIMARY KEY, name TEXT, role TEXT, bio TEXT, image_url TEXT, image_alt TEXT);
CREATE TABLE media (id TEXT PRIMARY KEY, name TEXT, alt TEXT, credit TEXT, r2_key TEXT, url TEXT, created_at TEXT);
CREATE TABLE site_config (key TEXT PRIMARY KEY, value TEXT);  -- name/tagline/nav/copyright/featuredOrder
CREATE TABLE builds (no INTEGER PRIMARY KEY, created_at TEXT, note TEXT, site_data_key TEXT);
-- CMS表示用ユーザー (認証情報はHeroku Postgres。UUIDを共通キーとする §9.1)
CREATE TABLE cms_users (id TEXT PRIMARY KEY, email TEXT, display_name TEXT, role TEXT, locales TEXT, categories TEXT, status TEXT, password_hash TEXT, totp_secret TEXT, totp_pending TEXT, totp_pending_expires TEXT, recovery_codes TEXT, author_title TEXT, bio TEXT, image_url TEXT, image_alt TEXT);

-- 検索用インデックス (API設計 files/P1_API設計.md §3 の一覧フィルタに対応)
CREATE INDEX idx_posts_status ON posts(status);
CREATE INDEX idx_posts_category ON posts(category);
CREATE INDEX idx_posts_published ON posts(published_at);
