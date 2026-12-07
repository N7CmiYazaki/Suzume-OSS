# 成果物⑦：自作CMS「（仮）PressLine」レイアウト提案仕様書

**版**: v1.0 ／ **日付**: 2026-11-11
**入力**: 成果物①〜⑥⑧ ＋ **⑨（3コンソール構成要素・思想・共通点＋The Keyword/EmDash/BiaB等のCMS事例統合──v1.0の新規入力）**
**変更履歴**: v1.0=§9を廃して技術スタック推奨章（Astro6＋TS＋Tiptap/PortableText＋Cloudscape-admin等、⑨のEmDash実測準拠）に全面改訂／v0.2=§6管理コンソールを⑧の3社レイアウト調査で改訂（シェル=AWS系骨格＋GCP系下段ドロア＋Azure系コマンド語法、一覧のProperty Filter/Collection preferences、通知sticky stack、密度切替、エディタのhelp panel/drawer、F画面のブレード比較ビュー）
**対象読者**: 設計・実装（FE/BE/インフラ）、編集運用
**スコープ**: CMSが生成する **読者面（public site）のレイアウト** と、**管理コンソール（admin console）のレイアウト** の2面。実装言語・ホスティング選定は第9章の推奨に委ね、本書は「見た目と配置の仕様」として中立に書く

---

## 1. 目的とゴール

1. エンタープライズブログ（多カテゴリ・多言語・複数著者）を1つのCMSで運用するための標準レイアウトを確定する
2. 「読者面 = エディトリアル文法（①〜⑤の収束結果）」「管理面 = クラウドコンソール文法（⑥のC1〜C12）」を**同一トークン・同一ビルド管理**で束ねることを設計原理とする
3. 各項目に調査根拠（①〜⑥のどこ）をトレース可能にし、恣意的なデザイン判断を排除する

**非ゴール**: 収益化UI、購買ファネル、会員課金、コメント以外のソーシャル統合（P2扱いで拡張点のみ示す）

## 2. 設計原則（調査から帰納）

| # | 原則 | 根拠 |
|---|---|---|
| P1 | **3段ナビ**: 本サイトグローバル → ブログ局所（セクション/カテゴリ） → 記事内。ブログは必ず「第2ブランド面」を持つ | ①§3-3、④§1（localnav/uni-nav/contextual-nav） |
| P2 | **読者は1ページにつき1回だけ選択する**: 単一ヒーロー→セクショングリッド→新着フィードの縮小順序。ページネーションは使わず「もっと見る」 | ②§2.1、④§1、⑥（AWSの旧型ページネーションは反面教師） |
| P3 | **カードは要素順が規格**: 画像→eyebrow→見出し→抜粋→メタ（<time>+byline）。枠・影なし、境界は余白と面で作る | ⑤§1/§6 |
| P4 | **統一=ビルド/バージョン管理問題**: chrome・トークン・書体は番号付きバンドルで一括配信、記事作成UIはブレークポイントを定義しない | ②§1/§4.3、⑥（UHF 20261102、awsm/libra版号、BOQ hashバンドル） |
| P5 | **サーフェスで仕切る**: 背景3階層＋hairline 1px、装飾はアクセント1色のみ。ダーク/ハイコントラストは媒体クエリ＋クラス切替の両対応 | ③§1/§4、⑥（Azure body.dark） |
| P6 | **検索ファースト**: 読者面も管理面も、グローバル検索箱がナビより先。管理面はコマンドパレット（⌘K）に拡張 | ⑥C2（Unified Search/Portal global search） |
| P7 | **管理面はコンソール**: スコープピッカー・お気に入り・リセント・ウィジェットダッシュボード・文脈左ナビ・状態=URL・役割IAMを標準装備 | ⑥C1/C3〜C7/C10/C12 |
| P8 | **API-first**: 全エンティティはRESTで読める。加えてMCP/CLI端子を備え、人もAIエージェントも同一権限モデルで編集する | ⑥§6 EmDash、Azure wp-json、④§5 |
| P9 | **多言語はパス**（/ja/…）＋ hl パラメータ併用。ccTLD・言語サブドメインは使わない | ①§3-2、⑥（AWS Editions / GCP blog/ja?hl=） |
| P10 | 画像は**自動変換エンドポイント**（`/media/{id}/{name}?w=…&f=webp` 形式のURL導出）と 16:9/1:1 比率・`max-WxH` 運用で管理する | ⑤§4、⑥GCS max-900x900 |

## 3. 全体構成とURL設計

```
blog.example.co.jp/                     ← 同一オリジン配下パス推奨（親サイト <locale> ツリーの子孫）
├── /<locale>/…                          例 /ja/ /en/（ロケールはパス先頭。言語切替は同パスミラー＋hlクエリ併用可）
├── /<locale>/blog/                      ブログ局所（第2ブランド面）
│     ├── /<locale>/blog/<category>/<slug>/   記事（カテゴリ=URL階層、GCP方式）
│     ├── /<locale>/blog/topics/<term>/       タームハブ（カテゴリ/タグ/コレクション集計ページ）
│     ├── /<locale>/blog/authors/<byline>/    著者ハブ
│     └── /<locale>/blog/search/?q=…          検索結果
├── /wp-sitemap.xml・/rss.xml・/feed/<category>.xml
├── /media/{id}/{basename}.{max-WxH}.{ext}   メディア変換エンドポイント（P10）
└── /console/…                           管理コンソール（第6章。読者面と同オリジン可、サブドメイン admin. でも可）
```
- 記事スラッグは日付なしの不変slug基本（移動に強い）。一覧の旧記事は `/blog/page/<n>/` ではなく **カーソルロード**（URLは `?before=<id>` で表現＝共有可能）
- 静的配信: chrome・トークンCSS・書体は `assets.example.co.jp/<name>/<build>/…`（**URLにビルド番号**。④P4）。ページHTMLはISR/静的生成＋エッジキャッシュ

## 4. コンテンツモデル（レイアウトに効く範囲）

| エンティティ | 主要フィールド | レイアウト上の役割 |
|---|---|---|
| Post | title, slug, status(draft/review/scheduled/live/archived), **eyebrow**, excerpt, body(ブロック配列/Portable Text), featured_image, category(1親), tags[n], collections[n], locale, translation_of, bylines[n], published_at, reading_time(自動) | カード解剖学（§5.2）の各スロットに1:1対応 |
| Page | 同上からtaxonomy除く＋ **sections[]**（フロント/ハブページの組立用。§5.1） | 「フロントページ＝セクションの順序リスト」で編集可能にする（⑥AWS `data-eb-slot`／BiaB section の教訓） |
| Media | id, origin, alt(caption), credit | 変換URL導出、`max-WxH`/srcset |
| Term | category階層≤2、tag フラット、**collection**（特集。heroカルーセル単位） | フィルタチップ（④§5）と局所ナビ |
| Byline | name, role, avatar, bio, socials | メタ欄・著者ハブ（⑤byline アバター） |
| Menu | 局所ナビ（blogローカル）＝スラグ/ラベル/並び順を**設定データで宣言**（①§3-4 MS contextual-nav方式） | chrome部品へコンパイル |
| Redirect | from,to,code | IA変更の安全装置 |
| Revision / ActivityLog | 全エンティティdiff＋who/when | 編集画面diffビュー（§6.4） |
| Comment | 承認状態 | ダッシュボード通知 |

- ロール: Owner / Editor（公開・全セクション） / Author（自分の記事） / Translator（locale限定編集） / Viewer（下書き閲覧可）／ スコープ=サイト×ロケール×カテゴリ（⑥C12）

## 5. 読者面レイアウト仕様（public）

### 5.1 ページ骨格（全ページ共通の文法）

```
┌────────────────────────────────────────────┐
│ [G] グローバルヘッダー（親サイト継承・部品）        │ 54–64px、統一ソース
│ [L] ブログ局所ナビ: ブランド名 ｜カテゴリチップ群 ｜検索│ flyout/drawer（モバイル）
│ [H] ヒーロー層: 特集1記事（全幅16:9）or カルーセル │ スワイプ式(max-md)
│ [S] セクション: eyebrow見出し＋カードグリッド ×n   │ 12カラム、比率で段差
│ [F] 最新フィード: 2〜3列カード＋「もっと見る」      │ ページネーション禁止(P2)
│ [T] フッター部品: ニュースレター/関連リンク            │ オプション
│ [X] グローバルフッター（親サイト継承）             │
└────────────────────────────────────────────┘
```
- 上段ほどカード大（hero=12col, 大=6col×1+4col×2, 標準=3〜4col, compact=単列リスト）—「縮小順序」(②§2.1)
- 各セクションはCMSの `sections[]` から生成（編集者が並び替え・有効化/無効化）。**フロントComposer**はコンソール§6.2-F画面
- 記事ページ骨格: `[G][L] → 記事ヘッダー(eyebrow/H1/デック/byline/読了時間/share) → 本文（最大幅 680–720px・本文17px相当）→ 素早く要約ボックス(optional) → 筆者カード → 関連記事（カテゴリ内relevance） → [X]`。ヒーロー画像はヘッダー全幅 or 本文内、**本文カラムの外へはみ出す図版/コードを許す**（wideブロック）

### 5.2 カード仕様（コンポーネント `pc-card`）

```
variant: hero | feature(4col) | standard(3-4col) | compact(list)
[画像 pc-card__media] 16:9（standard）/1:1（feature任意） srcset+sizes（ブレーク対応で実寸計算値）
[eyebrow]  14px/500/ls .02em 大文字またはカテゴリは色なしテキスト表記
[見出し]   display書体 600。hero=clamp(24→40) / standard 20–24
[抜粋]     1–2行 line-clamp、text/70グレー
[メタ]     <time datetime> ・ byline（アバター24–32px重叠表示可） ・ 読了分（Azure read-time準用）
```
- リンク: カード全体に1リンク（`rel=bookmark`）、見出し hover で下線/色、**枠・影・角丸多重を禁止**（⑤§6-4）
- 初出カードのみ `fetchpriority=high`、他 lazy（⑤§4）。高コントラスト時の `--pc-card-high-contrast` variant 定義（Apple tile-button 準用）

### 5.3 ハブ・一覧・検索
- カテゴリ/ターム/著者ハブ = §5.1骨格からヒーローを省き「フィルタチップ行（`uni-filter-tags`相当）＋フィード」
- 検索結果: 検索語ハイライト、`type:post|collection|author` フィルタ、件数+カーソル

### 5.4 デザイントークン（`tokens.json` → CSS変数ビルド配信）

| カテゴリ | トークン（例） | 値・方針 |
|---|---|---|
| surface | `--pc-surface-1/2/3` | #fff / gray-50 / gray-100。ダーク時 #0e1114/#161a1e/#1f242a |
| border | `--pc-hairline` | 1px gray-200（#D2D2D7級）。focused outline 2px accent |
| accent | `--pc-accent(-text,-soft)` | ブランド1色。hoverは**色相を変えず色のみ**（③§5） |
| text | `--pc-text/secondary/tertiary` | 100/70/50%。抜粋=secondary、メタ=tertiary |
| spacing | `--pc-sp-1..8` | 8px基準: 8/16/24/36/48/64/96/120（Google spacer準拠）。セクション上下=5(sp-5)以上 |
| radius | `--pc-r-sm/md/pill` | 8 / 16 / 999px。**チップとCTA=ピル、画像16、カード容器直角** |
| motion | `--pc-ease/-dur` | 200ms cubic-bezier(.2,.8,.2,1)。reduced-motion で全停止 |
| type | `--pc-display / --pc-body / --pc-mono` | display: ブランド系（例 Google Sans系或いは Inter Tight）、body: text光学サイズ系（SF Pro Text / Google Sans Text / Inter）、**和文は後段フォールバックで Noto Sans JP を明示読込**（②§2.3） |
| layout | `--pc-page-max` 1280・`--pc-grid:12fr`・gutter 16→48 | 記事本文 `--pc-prose: min(680px,83.333%)` |
| header | `--pc-chrome-h` 56・`--pc-cta-h` 48 | タッチターゲット48px下限（②§4.2-5） |

### 5.5 レスポンシブ（実測収束に合わせる）
| ブレークポイント | 挙動 |
|---|---|
| <480 | 単列。局所ナビ=ドロワー、ヒーロー=縦積み or カルーセル、画像 92vw、gutter16 |
| 480–767 | 標準カード2列、byline短縮（アバター＋名） |
| 768–1023 | 3列、セクション帯（surface-2）開始 |
| 1024–1439 | 4列、ヒーロー左右分割可 |
| ≥1440 | `--pc-page-max`固定で左右余白、feature 4col×3 |

- 記事リストとchromeの2層ブレーク定義（部品側/Blog側）を分離（②§4.3）。コンポーネントは自前の media query を最小限にコンテナ幅クエリ（`@container`）優先で持つ

### 5.6 ダークモード・アクセシビリティ
- `prefers-color-scheme` 自動 ＋ ヘッダーの明示トグル（Azure `body.dark` 方式でhtmlクラス切替、localStorage永続）/ `forced-colors`・`prefers-contrast` variant
- 意味づけ: `<article>`+JSON-LD BlogPosting/Person（GCP方式）＋マイクロデータ併用可（AWS方式）。`<time datetime>` は必ず略さず正式値（⑤§5）
- OG: 16:9 1200×630、canonical、hreflang（ロケールミラー全ページ）
- キーボード/フォーカス: リンクはカード全体→見出しフォーカスで ring、skip-link、コントラスト 4.5:1以上

## 6. 管理コンソールレイアウト仕様（/console）

> 設計思想: **クラウドコンソールの10要素（⑥§4.3 Azure公式）+ C1〜C12を、コンテンツ管理というドメインにそのまま翻訳する**。AWS/ Azure/ GCPがいずれも到達した「シェル＋スコープ＋検索＋文脈ナビ＋パーソナライズ」の収束解が、CMS管理UIの最適解でもある（⑥§5）。

### 6.0 系譜の選択（⑧レイアウト調査に基づく明示的採用）

| 領域 | 採用系譜 | 理由（⑧§6对照） |
|---|---|---|
| シェル骨格（左ナビ常駐・docked/flyout・split panel・Content Layout上限幅） | **AWS系（Cloudscape App Layout）** | 常駐機能ツリーは「毎日同じ画面で作業する編集者」に最適。水平-280pxは許容 |
| メニュー外側（文脈コマンド） | **Azure系**（service menu=検索内蔵・コマンドお気に入り・展開状態永続化／command bar常駐） | 記事編集という「対象内タスク」の発見性を最大化 |
| 実行・プレビュー領域 | **GCP系**（画面下段ドロアを常設語法化。開閉・独立窓化可） | 編集画面の水平幅を奪わずにプレビュー/ログ/CLIを併走 |
| 多対象同時閲覧 | **Azure系ブレードを限定採用**（レビュー/翻訳比較ビューのみ横積層可） | 通常作業はpush/split、比較作業のみ積層のハイブリッド |

### 6.1 シェル（全画面共通の恒久枠）

```
┌──────────────────────────────────────────────────────────────┐
│ [☰] PressLine ▾ site:main ▾ locale:ja ▾ env:編集 │ 🔍検索⌘K │ 🔔 │(?)│ 👤Editor▾ │ (P7) │
├──────────────┬───────────────────────────────────────────────┤
│ 左ナビ        │ ページヘッダー: 対象タイトル＋ステータスチップ ▪パンくず │
│ ▼Favorites ★ │ ───────────────────────────────────────────── │
│  Recents     │      メインペイン（ハブ→一覧→編集 ブレード）      │
│ ─────────    │      （command bar: selection/action/view）   │
│ Overview     │                                               │
│ Content ▸    │                                               │
│  Posts Pages │                                               │
│  Media       │                                               │
│  Taxonomy    │                                               │
│  Bylines     │                                               │
│ Site ▸       │                                               │
│  FrontComposer│                                              │
│  Menus Redirects│                                            │
│ Engage ▸     │                                               │
│  Comments    │                                               │
│ Settings ▸   │                                               │
│  Users/Roles │                                               │
│  Tokens/Theme│                                               │
│  API/Import  │                                               │
│ Tools: Preview/Lint/Logs │                                    │
├──────────────────────────────────────────────────────────────┤
│ [D] ▲ボトムドロア（既定は畳む）: ライブプレビュー・公開ジョブログ・一括CLI   │
└──────────────────────────────────────────────────────────────┘
```
| シェル要素 | 仕様 | 出典転用 |
|---|---|---|
| トップバー（56px・全画面固定） | 左: ☰トグル（docked/flyout切替）・ブランド名。中: **スコープピッカー3連（site / locale / env（preview/publish）** を常設。右: **グローバル検索（⌘K）**・通知ベル・ヘルプ・アカウント（role表示） | Azure page header / AWS Unified Navigation / GCP project picker |
| グローバル検索 ⌘K | コマンドパレット。検索対象: 記事/ページ/メディア/ターム/ユーザー/設定項目/アクション（「記事を公開する」等）。`/`接頭辞で検索種別フォーカス（AWS `/Resources` 方式）。履歴とお気に入り統合 | ⑥C2 |
| 通知ベル | 公開ジョブ成否・コメント承認・レビュー依頼・翻訳差分。クリック→通知パネル（既読/フィルタ） | AWS Health / Portal notifications |
| 左ナビ | 4分類（Content/Site/Engage/Settings）＋Tools。**Favorites（星でピン）とRecents（自動10件）を最上部固定**。各ノードに未処理バッジ（承認待ちn）。展開状態はユーザー毎永続化 | ⑥C4/C5 |
| パンくず＋戻る | ブレード階層=URL階層（`/console/ja/posts/1234/edit`）。Backで1つ戻る（Azure breadcrumb 2） | ⑥C10 |
| ステータスチップ | 編集対象の live/draft/scheduled を常時表示。live中編集は「変更は下書きのみ反映」ツールチップ | EmDash publish semantics |
| 通知表示方式 | **Flashbar語法**：コンテンツ上端にstickyな通知カードスタック（dismissible・同種group化・重大順）。ベル一覧 とは別枠で「今この画面の結果」を出す | ⑧§2（Cloudscape sticky flashbar）/⑧収束④ |
| ボトムドロア[D] | シェル直下半画面ドロア（既定畳み・独立窓化可）。中身=ライブプレビュー／公開ジョブログ／一括CLI。**画面遷移せず常駐** | ⑧§3（GCP Cloud Shell語法）・6.0 |
| 密度切替 | 行high 48px（regular）/36px（compact）をユーザー設定で保存。テーブルは列表示・並びも画面別に永続化 | ⑧§2（Collection preferences）・⑦§7 |
| 文脈ヘルプパネル | 右折り返しレール（任意）。画面内の?アイコンで該当トピック（編集ガイド・§5カード仕様の抜粋）を表示し、作業を失わない | Cloudscape help panel |

### 6.2 画面一覧と基本レイアウト（ハブ→一覧→詳細）

| 画面 | ルート | レイアウト |
|---|---|---|
| A Overview | `/console/{scope}/` | **ウィジェットグリッド**（後述6.3） |
| B Posts/Pages | `…/posts?status=&cat=&q=&before=` | **3ペイン**: 左=Saved Views（お気に入り化可）320px・中=テーブル（頭部に**Property Filter=条件chips複合検索**＋全文検索＋密度切替。⑧収束③の標準語法）・右=詳細プレビュー（split/drawer、選択時のみ440px）。モバイルは 一覧⇄詳細のスタック |
| C Editor | `…/posts/{id}/edit` | 後述6.4 |
| D Media | `…/media` | ギャラリー（1:1サムネ、⑤Google simple card 準用）＋右ドロワー（alt/credit/変換URL/srcset確認/差し替え）。複数選択→一括alt、CSV |
| E Taxonomy | `…/taxonomy` | ツリー表（category階層）＋タグクラウド表。ドラッグ並替、使用数カラム、マージダイアログ |
| F FrontComposer | `…/front` | ドラッグ&ドロップの**セクション順リスト**（型:hero/feature-grid/feed/cta-banner）→右にLive Preview。読者面の§5.1をそのままオーサリング（AWS `data-eb-slot`、BiaB section ブロックの教訓） |
| G Menus | `…/menus` | ツリー＋ドラッグ並び替え、プレビューは局所ナビの実寸表示 |
| H Comments | `…/comments` | ステータスタブ（承認待ち/承認/迷惑）＋一覧。Row内クイック承認（コマンドバーに集約） |
| I Users/Roles | `…/settings/users` | 表＋招待ダイアログ。**ロール×スコープ（locale・カテゴリ）マトリクス**エディタ |
| J Theme/Tokens | `…/settings/theme` | トークンフォーム（色・角丸・書体）→変更即時プレビュー。公開はビルド発番制（P4） |
| K Import/Export | `…/tools/import` | WordPress/WXR・EmDash・Markdown インポーダ（⑥EmDash importer準用）。dry-run差分レポート |
| L Activity/Audit | `…/tools/logs` | リビジョン/公開/権限変更の時系列。記事IDでフィルタ |

- 全一覧: フィルタ・ソート・ページは**URLに完全同期**（C10）。選択操作はcommand barへ集約（公開/移動/ラベル付/エクスポート）
- テーブル情報密度はCloudscape基準（row high 48px、コンデンス36px切替、ヘッダ固定）
- **多対象比較ビュー**（`/compare/<ids>`、最大3ペイン横並べ）：レビュー・翻訳diff時のみブレード式を許容（6.0の限定採用。Esc/×で peel close、各ペイン独立URL状態）

### 6.3 Overview（ダッシュボード）— コンソール式の組立UI
既定ウィジェット（2列基準、Regular/Extendedリサイズ、追加/削除/並べ替え、状態保存）:
1. My recent drafts 2. レビュー待ちキュー（承認ワークフロー） 3. 今週の公開/予約 4. 人気記事 Top10（GA4連携 or built-in PV集計） 5. コメント承認 6. 翻訳ギャップ（live済みロケール差分リスト） 7. ビルド/配信ステータス（最終発番、キャッシュ状態） 8. SEO/アクセシビリティ lint警告

→ 「Cost & Usage/Health/Trusted Advisor」の**コンテンツ版**。AWS Console Home（⑥4.1）の機構をそのまま流用

### 6.4 記事エディタ（C画面）— レイアウト仕様

```
┌─ command bar: ← | [status] [プレビュー][リビジョン][… ] ──── [Save draft] [Schedule ▾] [Publish ▾] ─┐
│ ┌──────────┬──────────────────────────┬────────────────┐ │
│ │ 左rail    │  編集キャンバス（最大760px中央揃え）            │ │ 右rail 320px
│ │ (折り畳み │  title (display 32px)                    │ │ ・Visibility:locale/翻訳
│ │  可) ブロ │  slug(自動生成・手動可)                    │ │ ・Eyebrow/Category/Tags
│ │ ク一覧    │  ───────────────────────                 │ │ ・Featured image(16:9 cropper)
│ │ (見出しア │  [本文ブロックエディタ]                    │ │ ・Excerpt ・Bylines(順序)
│ │ ウト/検索)│   · paragraph/heading/quote           │ │ ・SEO(canonical/OG/
│ │          │   · image/media/code/embed/notice      │ │    noindex)
│ │          │   · columns/card-grid(読者面カード配置ブロック)   │ │ ・Activity(自動保存/
│ │          │   · wide-break図版(本文カラム外へ)         │ │    レビュー)
│ └──────────┴──────────────────────────┴────────────────┘ │
├─ 下部トグル: [コード/PT(PortableText)表示] [Preview(デスク/モバイル切替・共有リンク)] ─────┤
└────────────────────────────────────────────────────────────┘
```
- **ブロックエディタ**（Gutenberg/EmDash Portable Text準拠）: /パレット起動、ドラッグ並替、ブロック設定は右rail内インライン。見出しはアウトライン（左rail）で階層ジャンプ
- 保存: 自動保存（draft revision）＋明示 Save。明示的 **Revisions**（diffビュー: ブロック単位追加/削除/変更、ロールバック）
- ステータス機械: `draft → in_review → approved → scheduled → live(archive可)`。Schedule は日時指定＋予約リストに自動露出（EmDash schedule準用）
- **Preview**: 読者面コンポーネントをiframe実物表示（ブレーク切替 390/768/1280）。編集キャンバス内で開くか、**ボトムドロア[D]に常駐**（GCP式・水平幅を消費しない）。下書きプレビューリンクはトークン付き期限URL
- 右railは**カードスロットとの1:1対応**を視覚化（eyebrow→chip、excerpt→抜粋…）。入力の不足は lint で警告（alt未設定、読了時間 長すぎたら非表示）
- AI端子（任意・P2）: シェルの常駐アシスタント（Copilot/Gemini方式）で下書き・要約・メタ生成。**編集権限はロール配下のみ**（EmDash MCPモデル）

### 6.5 コンソールのレスポンシブ・テーマ
- ≧1280: 3ペイン／ 768–1279: 左ナビflyout・右railオーバーレイ／ <768: 単一スタック＋FAB作成ボタン。編集は読み取り中心で可、最小操作は44px以上
- ダーク: 媒体クエリ＋明示トグル（body class）、forced-colors対応。トークンは読者面と**同一 `tokens.json` 由来**（P4/P5）
- モーション: hover色中心・reduced-motion全停止。「保存済み」等のステータスは色以外（アイコン/テキスト）で二重符号化

## 7. 共用インフラ統制
1. **ビルド番号配信**: `assets/pc-chrome/<build>/…`、`pc-tokens/<build>/…`。読者面・コンソールで同一バンドル参照（UHF/awsm方式）。ロールバックは発番戻し
2. **API**: `/api/v1/{locale}/{collection}` REST（CRUD・カーソル）・`/api/search`。OpenAPI公開 → MCPサーバ/CLI生成で「人と同じ権限でAIが編集」（P8）
3. **権限=設定データ**: ロール定義・スコープをJSON宣言しシェルとAPIが同一ソースを読み取（contextual-navの教訓①§3-4）
4. キャッシュ/ISR: 公開時は再検証、プレビューは常に origin 直

## 8. フェーズと受け入れ基準（抜粋）
| Phase | 範囲 | 受け入れ例 |
|---|---|---|
| P0 | シェル＋Posts CRUD/メディア/ターム＋静的読者面（ヒーロー/グリッド/フィード/記事詳細）/RSS/sitemap/OG | 一覧URLで全フィルタ共有可能。カードが§5.2準拠。Lighthouse a11y≥95 / SEO≥95 |
| P1 | FrontComposer、revisions/schedule/preview link、roles×scope、⌘K、通知、翻訳ギャップ、WPインポート | 2人同時編集で競合検知。投稿者ロールで他カテゴリ非表示 |
| P2 | ダッシュボード組立、AI補佐、MCP/CLI、コメントワークフロー、SEO lint、AB発番運用 | … |

## 9. 推奨技術スタックとアーキテクチャ（v1.0／⑨ EmDash実測に基づく）

### 9.1 四択の評価
| 案 | 内容 | 評価 |
|---|---|---|
| A. EmDash採用（fork含む） | Astro6+TS full-stack、admin一体、PT編集、MCP/CLI、WP import | **P0スコープなら最短**。ただし§6のコンソール的UI（Property Filter・Saved Views・ボトムドロア・FrontComposerの多ペイン）はadmin拡張（plugin/admin page API）が必要で、独自UI実装コストは残る。将来の取り換え先としても最优（相互運用設計を9.4に） |
| B. **同スタック自前実装（推奨）** | EmDashと同じ語法（Astro＋TS＋Portable Text＋型スキーマ）で、§5/§6のレイアウト仕様を忠実に作る | ⑧§6.0の「AWS系骨格＋GCP系ドロア＋Azure系コマンド」を**デザイン意図どおり**実装できる唯一の道。コスト増はadminコンポーネント |
| C. ペイロード（Payload CMS等TS headless） | React admin内蔵、スキーマ駆動 | 管理画面が独自语法（§6.1〜6.2とずれ）。「adminを乗せ替える」位だとBより高くつく |
| D. WordPress＋テーマ（BiaB方式） | 実働実績最大・導入易 | ブロック=DS設計は採る。ただし**§6のコンソールUI・型スキーマ・MCP・passkeyは得られない**。既存WP資産移行先（K画面）として位置 |

→ **結論: B（「EmDash互換語法の自前実装」）**。小規模（単一言語単一サイト・10人以内）ならAから始め、§6要件が厚くなったらBへ移行する二段構えも可（Portable Text＋WXRなら移行費用小）。

### 9.2 層別スタック（B案の構成）
| 層 | 選定 | 根拠・役割 |
|---|---|---|
| リポジトリ | **pnpm workspace ＋ catalog** ＋ Turborepo、changesets、Renovate、ESLint/oxlint、Playwright（e2e）、Lighthouse CI | EmDash repo実測と同制式（開発体験を既証の構成へ揃える） |
| 言語 | **TypeScript 一元（Node 22 LTS / workerd併用可）** | ⑨4.2。型スキーマ→TS型生成が§4/§6.4の前提 |
| 読者面 | **Astro 6**（SSG/ISR、 islands不要ならゼロJS）＋ Tailwind CSS 4（トークン駆動theme） ＋ `astro-portabletext` | EmDash theme方式そのもの（§5.1骨格=layouts/components／§5.4トークン=tailwind theme＋CSS vars）。SEO/CLS/軽量で④⑤準拠が容易 |
| admin（/console） | **React（18/19）＋ TanStack Router/Query** をAstroサイト内 islands（または別app同一モノレポ）で。**シェル部品は§6.0=AWS系**として実装；可能なら**@cloudscape-design/components（AppLayout/Table/PropertyFilter/CollectionPreferences/Flashbar/drawer/split/wizard）を直接採用** | Cloudscape=コンソール3社のうちAWSの実装そのもの（⑧§2）。admin=i18nにLingui（EmDash実測） |
| エディタ | **Tiptap（ProseMirror）＋ schema制約（許可ノード/マーキング）**、本文=**Portable Text JSON**、block=§5.2カードスロット対応のschema | EmDash実測（@tiptap×22＋@portabletext）。Gutenberg→PT変換コンバータが既存＝移行に使える |
| API | **Hono**（Node/workerd両対応）REST＋OpenAPI→クライアント/ MCPサーバ生成。**zod** でスキーマ一元 | REST/型/MCP（P8）を1本のスキーマから。`/api/v1/{locale}/{collection}` |
| DB | **Kysely ＋ PostgreSQL**（managed。単一サイト運用ならSQLite/D1モード切替）；content/revisions/tokensを分離、collection単位テーブル（EmDash方式） | KyselyはEmDash実測（ dialect非依存）。§4のエンティティ＋revisions（diffビュー）対応 |
| 認証・権限 | **Passkey（WebAuthn）既定＋OIDC/SSO**（jose）、RBAC=§4ロール×スコープを**ポリシーJSON宣言**（§7） | EmDash=passkey既定＋pluggable SSO。シェル/APIが同一ソースを読取 |
| メディア | R2/S3＋画像変換Worker（`/_image?href=&w=&h=&f=webp` 様式＝**Cloudflareブログ現用**）＋react-image-crop | ⑤§4/⑥GCS `max-WxH` からの帰結＝URL導出変換。§5「P10」 |
| 検索 | サイト内=Minisearch（小）/Meilisearch（標準）。admin=⌘Kのバックエンド統合 | ⑥C2。検索種別フォーカス（`/Resources`様）をindex typeで |
| 公開系 | 予約公開=キュー Workers Queues（NodeならBullMQ）→ISR再検証/webhook＋Flashbar通知。ビルド番号=**deploy时每度発番**（§7-1） | ⑥UHF/awsm方式の実装 |
| i18n | **パスロケール（/ja/）＋hl互換リダイレクト**、astro i18n routing、Lingui（admin UI文書）| P9。hreflang=§5.6。翻訳gap=§6.3ウィジェット6 |
| トークン | `tokens.json` → Style Dictionary →（a）CSS vars（読者面）（b）Tailwind theme（c）Cloudscape theme overrides（admin） | **同一ソース→両面**（P4/P5、⑧「デザイン言語=実装単位」） |
| プラグイン拡張 | capability宣言manifest＋フック（§7 API）。**将来workerdサンドボックス（Dynamic Workers）へ移植可能な境界**で実装 | EmDash 1.0の設計（⑨4.2）。今全部は不要、**フック名を同一に**保つ |
| 展開 | 第一候補 Cloudflare（Pages/Workers/R2/D1 or Postgres外部）＝scale-to-zero・ISR・edge cache。第二 anyNode（Docker/compose）（EmDashも同構成） | §3静的配信＋§7-4 |

### 9.3 リポジトリ構成（案）
```
/apps/web         … Astro 読者面（layouts/§5.1・components/pc-card§5.2・theme=tailwind+tokens）
/apps/console     … React admin（AppLayout§6.1・画面A–L§6.2・Editor§6.4）※Cloudscape利用可
/packages/schema  … zod/スキーマ→PT・TS型・OpenAPI・seed（§4。EmDash seed.json様式準拠）
/packages/tokens  … tokens.json→Style Dictionary（§5.4）
/packages/blocks  … PTブロックと読者面レンダラの対応表（§5.2/§6.4）
/packages/api     … Honoルータ RBAC policy・queue・image/worker・search
/e2e              … Playwright（§8受入）
```

### 9.4 相互運用・脱出ハッチ
- 本文は**Portable Text**、設定は**seed JSON**、認証はOIDC、インポートはWXR——すべてEmDashとの共通語法に留め、「A案への縮退」「EmDash→本CMS→EmDash」の往復を可能にする
- Gutenberg→PT／Contentful→PT変換は既存OSS流用（⑨4.2）
- WP系移行はK画面（§6.2）。byline/category/taxonomyマッピング表を同梱

### 9.5 非機能予算（初期）
- LCP<2.0s（ヒーロー画像fetchpriority+size明示⑤§4）・CLS<0.05・読者面JS<50KB（islands不要ページ）・adminのキーボード操作にコマンドパレット以外でショートカット不要設計（react-hotkeys-hook相当で`⌘S`保存/`⌘K`/Esc閉）
- 監視: 公開パイプライン成功率・ISRエラー・lint（alt/contrasto/404）→Overviewウィジェットへ

## 10. トレース性マトリクス（仕様→調査）
| 仕様 | 根拠 |
|---|---|
| 3段ナビ/局所ナビ | ①§2・§3-3、④§1 |
| hero→grid→feed、もっと見る制 | ②§2.1、④§1 |
| カード要素順・枠影禁止 | ⑤§1・§6-4 |
| トークン数値（8px・ピル・サーフェス3層・accent1色・hairline） | ②§2.3-2.4、③§1-4 |
| ブレーク2層・48px・CLS・reduced motion | ②§4.2 |
| 和文フォールバック・display/body分離 | ④§4 |
| 多言語パス+hl・hreflang | ①§3-2、⑥2.2（/blog/ja?hl=） |
| カテゴリ=URL階層 | ⑥2.2（GCP products構造） |
| read-time・body.dark・ブロックカード | ⑥2.3（Azure実測） |
| コンソール10要素→6.1シェル | ⑥4.3（Azure公式） |
| ⌘K統合検索=/Resourcesフォーカス | ⑥4.1・C2 |
| スコープピッカー（site/locale/env） | ⑥C3 |
| Favorites/Recents/ピン | ⑥C5 |
| ウィジェット Overview | ⑥4.1 Console Home・C6 |
| コレクション中心の作業面(F画面) | ⑥C7（All Applications/Cloud Hub） |
| revisions/schedule/MCP/AI権限 | ⑥§6 EmDash実測 |
| ビルド発番統一 | ②共通原則、⑥（UHF statics版号・awsm/libra/BOQ） |
| シェル5リージョン＋系譜選択（6.0） | ⑧§1・§6 |
| 左ナビ280px/split/drawer（AWS系骨格） | ⑧§2（Cloudscape App Layout） |
| Property Filter・Saved Views・Collection preferences | ⑧§2・§7-2 |
| 通知sticky stack（Flashbar語法） | ⑧§2・収束④ |
| ボトムドロア（プレビュー/ジョブログ/CLI） | ⑧§3（GCP Cloud Shell語法） |
| ブレード限定積層（比較ビュー） | ⑧§4（Azure） |
| 密度regular/compact＋docked/flyout | ⑧§5・§7-5 |
| 文脈service menu検索＋コマンドお気に入り | ⑧§4（Azure service menu）、⑥4.3-9 |
| 技術スタック9.2（Astro6/PT/Tiptap/Kysely/Lingui/passkey/MCP） | **⑨4.2（EmDash package.json・発表記事実測）** |
| テーマ=リポジトリ（seed JSON・DB権限なし） | ⑨4.2（EmDash theme方式） |
| カードの属性API・テンプレ強制 | ⑨4.1（The Keyword） |
| ブロック=DS実装単位／WP互換 | ⑨4.3（BiaB/Gutenberg） |

## 附録: 本仕様で参照した既存システム
The Keyword（blog.google＝統一部品配信型）／EmDash（型スキーマ＋サンドボックスプラグイン＋MCP）／Blog-in-a-Box（Gutenbergブロック配布）／AWS Console Home & Unified Navigation／Cloudscape（テーブル・コレクションUIの密度基準）／Google Cloud Console & Cloud Hub／Azure Portal（ハブ-ブレード-コマンドバーの語源）
