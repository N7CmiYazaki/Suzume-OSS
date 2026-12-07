import { blocksToMarkdown, DEFAULT_BLOG_TOKENS, type SiteConfig } from "./blog";
import { miraiRaw } from "./mirai-data";
import type {
  Byline, CommentItem, MediaItem, MenuItem, Post, RedirectItem,
  SavedView, Term, UserItem, Widget, ActivityItem, BuildRecord, Notice,
} from "./types";

export const CURRENT_USER = "編集部";

/* ---------- 生成アート (メディア追加時のフォールバック) ---------- */
const HUES: [number, number, number][] = [
  [219, 46, 46], [8, 62, 50], [88, 38, 42], [42, 60, 48],
  [318, 34, 44], [180, 50, 38], [222, 22, 48], [22, 48, 52],
];

export function artUrl(_motif: number, hue: number, ratio: "16x9" | "1x1" = "16x9"): string {
  const [h, s, l] = HUES[hue % HUES.length];
  const W = 1600, H = ratio === "16x9" ? 900 : 1600;
  const paper = `hsl(${h} ${Math.min(s, 30)}% 91%)`;
  const paper2 = `hsl(${h} ${Math.min(s, 26)}% 82%)`;
  const deep = `hsl(${h} ${s}% ${l}%)`;
  const mid = `hsl(${h} ${Math.max(s - 12, 18)}% ${Math.min(l + 18, 72)}%)`;
  const cy = ratio === "16x9" ? 330 : 560;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${paper}"/><stop offset="1" stop-color="${paper2}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="1080" cy="${cy}" r="230" fill="${deep}" opacity=".9"/><path d="M-40 ${H} L430 ${cy + 130} L760 ${H} Z" fill="${mid}"/><path d="M420 ${H} L900 ${cy + 260} L1420 ${H} Z" fill="${deep}" opacity=".7"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function mediaSrc(item: MediaItem, ratio: "16x9" | "1x1" = "16x9"): string {
  return item.dataUrl ?? artUrl(item.motif, item.hue, ratio);
}

export function mediaResolver(media: MediaItem[]) {
  return (src: string): string | null => {
    const m = src.match(/^\/media\/([^/]+)\//);
    const item = m ? media.find((x) => x.id === m[1]) : null;
    return item ? mediaSrc(item, "16x9") : null;
  };
}

/* ---------- Newsblog シード (Blogsiteproject 実データ由来) ---------- */
const AUTHOR_IDS: Record<string, string> = {
  "編集部": "b-team", "佐々木 遥": "b-sasaki", "森田 直子": "b-morita",
  "高橋 悠": "b-takahashi", "井上 真": "b-inoue", "小林 亮": "b-kobayashi", "山本 由衣": "b-yamamoto",
};

export const seedTerms: Term[] = Object.entries(miraiRaw.categories).map(([id, name], i) => ({
  id, kind: "category" as const, name, slug: id, parentId: null, order: i,
  desc: miraiRaw.categoryDescriptions[id],
}));

export const seedBylines: Byline[] = Object.entries(miraiRaw.authorProfiles).map(([name, p], i) => ({
  id: AUTHOR_IDS[name] ?? `b-${i}`, name, role: p.role, bio: p.bio, hue: i % 8, image: p.image,
}));

const altByUrl = new Map<string, string>();
miraiRaw.articles.forEach((a) => { if (!altByUrl.has(a.image)) altByUrl.set(a.image, a.imageAlt); });

export const seedMedia: MediaItem[] = Object.entries(miraiRaw.media).map(([name, url], i) => ({
  id: `m-${name}`, name, alt: altByUrl.get(url) ?? "", credit: "Unsplash",
  motif: i % 6, hue: i % 8, createdAt: "2026-10-01T09:00:00", dataUrl: url,
}));

const mediaIdByUrl = new Map(seedMedia.map((m) => [m.dataUrl!, m.id]));
const viewsOf = (id: string) => 400 + (id.split("").reduce((s, c) => s + c.charCodeAt(0), 0) * 37) % 2600;

export const seedPosts: Post[] = [
  ...miraiRaw.articles.map((a): Post => ({
    id: a.id, kind: "post", title: a.title, slug: a.id, eyebrow: "",
    excerpt: a.excerpt, body: blocksToMarkdown(a.content),
    featuredId: mediaIdByUrl.get(a.image) ?? null, featured: !!a.featured,
    category: a.category, tags: [], collections: [],
    locale: "ja", translationOf: null, bylines: [AUTHOR_IDS[a.author] ?? "b-team"],
    status: "live", publishedAt: `${a.date.replace(/\./g, "-")}T09:00:00`, scheduledAt: null,
    updatedAt: `${a.date.replace(/\./g, "-")}T09:00:00`, views: viewsOf(a.id), noindex: false, canonical: "",
  })),
  {
    id: "draft-reading-notes", kind: "post", title: "読書記録を、あとから効く形に残す", slug: "reading-notes-that-last",
    eyebrow: "", excerpt: "読んだ本を覚え書きではなく「問い」で残す。あとから検索に引っかかる記録のつくり方。",
    body: "読んだその日は覚えていても、一週間後にはほとんどを忘れている。記録の形を変えてから、読書が少しずつ資産になり始めました。\n\n## 感想ではなく、問いを書く\n\n「面白かった」では、あとから取り出せません。代わりに**その本が自分に投げかけた問い**を一行だけ残します。\n\n- 問いは一つでよい\n- 答えは書かない（変わっていくから）\n- 出典のページ番号を添える\n\n> 記録は要約ではなく、再会のためのものである。 — 編集部\n\n## 置き場所を一つに決める\n\nファイルは増やしません。既存のデジタルの庭の notes に、日付と書名で置きます。",
    featuredId: "m-libraryShelves", featured: false, category: "technology", tags: [], collections: [],
    locale: "ja", translationOf: null, bylines: ["b-kobayashi"], status: "draft",
    publishedAt: null, scheduledAt: null, updatedAt: "2026-11-14T15:20:00", views: 0, noindex: false, canonical: "",
  },
  {
    id: "sched-winter-light", kind: "post", title: "冬の光を部屋に招く、窓辺の整え方", slug: "winter-light-by-the-window",
    eyebrow: "", excerpt: "日照時間が短くなる季節こそ、窓辺の數分間。光の通り道をふさがない小さな整え方。",
    body: "冬は太陽が低く、部屋の奥まで光が届きます。その光を最大限に迎えるために、窓辺だけを少し整えます。\n\n## 光の通り道を空ける\n\n- 窓辺の背の高いものを移動する\n- カーテンを薄いものに替える\n- 鏡を光の反射に使う\n\n## 朝の二分間\n\n窓を開けて、光の量を確認する。それだけで一日の始まりが変わります。",
    featuredId: "m-morningRoom", featured: false, category: "ideas", tags: [], collections: [],
    locale: "ja", translationOf: null, bylines: ["b-morita"], status: "scheduled",
    publishedAt: null, scheduledAt: "2026-11-20T07:00:00", updatedAt: "2026-11-13T11:00:00", views: 0, noindex: false, canonical: "",
  },
  {
    id: "page-privacy", kind: "page", title: "プライバシーポリシー", slug: "privacy",
    eyebrow: "", excerpt: "このサイトでの情報の収集・利用・開示について。",
    body: "最終更新: 2026年10月1日\n\n## 1. 基本方針\n\nNewsblog（以下「当サイト」）は、記事の提供にあたり、利用者の皆様から取得する情報を、定められたポリシーに基づいて取り扱います。当サイトは個人を特定できる情報を、閲覧者本人の同意なくして第三者に提供することはありません。\n\n## 2. 収集する情報\n\n- **閲覧情報** — アクセス日時は、IPアドレスやユーザーエージェントを含む形で、一括集計されたかたちでのみ保持されます。\n- **検索キーワード** — 記事検索で入力された言葉は、ページ表示の目的に限りブラウザ内で取り扱われます。\n- **お問い合わせで提供される情報** — 氏名、連絡先などは、ご質問への回答目的にのみ使用します。\n\n当サイトはクッキーを用いていません。埋め込み画像は第三者の配信基盤から読み込まれるため、その事業者がアクセスログを取得する可能性があります。\n\n## 3. 情報の利用目的\n\n収集した情報は、記事内容の改善、サービスの安定運用、不正アクセスの防止に利用します。\n\n> 個人情報を、本人が想像できる目的を超えて利用しない。 — 当サイト編集方針\n\n## 4. 第三者提供と委託\n\n法令に基づく要請がない限り、第三者へ情報を提供しません。画像の配信とフォントの提供は外部基盤に委託しています。\n\n## 5. 情報の開示・訂正・削除\n\nご自身の情報について開示・訂正・削除のご請求がある場合は、お問い合わせ先までご連絡ください。\n\n## 6. お問い合わせ\n\n本ポリシーに関するお問い合わせは、当サイトのお問い合わせ窓口までお願いします。",
    featuredId: null, featured: false, category: "", tags: [], collections: [],
    locale: "ja", translationOf: null, bylines: ["b-team"], status: "live",
    publishedAt: "2026-10-01T09:00:00", scheduledAt: null, updatedAt: "2026-10-01T09:00:00", views: 90, noindex: false, canonical: "",
  },
  {
    id: "page-terms", kind: "page", title: "利用規約", slug: "terms",
    eyebrow: "", excerpt: "当サイトの利用条件、掲載記事の著作権、リンクや引用の扱い。",
    body: "最終更新: 2026年10月1日\n\n## 1. 適用範囲\n\n本規約は、Newsblog（以下「当サイト」）が提供するすべての記事、画像、およびページ構成の利用に適用されます。\n\n## 2. 掲載記事の著作権\n\n当サイトに掲載される記事・写真・図表の著作権は、それぞれ執筆者または当サイトに帰属します。個人利用を目的として記事を保存することは差し支えありませんが、再公開や収益目的の利用には事前の許可を必要とします。\n\n## 3. 引用とリンク\n\n- 出典を明記のうえ、引用の範囲で記事を活用できます。\n- 当サイトへのリンクは自由です。個別の報告は必要ありません。\n- トップページの以外のURLは将来変更される可能性があります。\n\n## 4. 掲載内容の取扱い\n\n当サイトは情報の正確さを保つよう努めますが、掲載された内容の利用により生じた結果について責任を負いかねます。\n\n## 5. 禁止事項\n\n1. 記事の無断転載、または改変した内容の公開\n2. 当サイトの表示構成を模倣したサービスの提供\n3. 掲載画像の再配布を目的とした一括取得\n\n## 6. 規約の変更\n\n本規約は変更することがあります。重要な変更については、トップページにて一回以上お知らせします。\n\n## 7. お問い合わせ\n\n掲載記事の再利用、取材のご依頼などは、当サイトのお問い合わせ窓口までご連絡ください。",
    featuredId: null, featured: false, category: "", tags: [], collections: [],
    locale: "ja", translationOf: null, bylines: ["b-team"], status: "live",
    publishedAt: "2026-10-01T09:00:00", scheduledAt: null, updatedAt: "2026-10-01T09:00:00", views: 60, noindex: false, canonical: "",
  },
];

export const defaultSiteConfig: SiteConfig = {
  name: miraiRaw.site.name,
  shortName: miraiRaw.site.shortName,
  tagline: miraiRaw.site.tagline,
  copyright: miraiRaw.site.copyright,
  nav: miraiRaw.site.nav,
  legal: miraiRaw.site.legal,
  contact: miraiRaw.site.contact,
  featuredOrder: ["feature", "quiet-interface", "local-energy"],
  blogTokens: { ...DEFAULT_BLOG_TOKENS },
  prSlots: miraiRaw.site.prSlots ?? { article: "", home: "" },
};

/* ローカル認証 (API未接続時) の初期パスワード。
   本番は Heroku Postgres の Argon2id ハッシュで検証する (§4.2)。 */
export const INITIAL_PASSWORD = "mirai-2026";
export const SEED_PASSWORD_HASH = "221cb8c49fd21f3b67f43805e9636245add3c5db34f9156449813b43b5ca07d1";

export const seedUsers: UserItem[] = [
  { id: "u-team", name: "編集部", email: "editors@mirai-journal.jp", role: "super_admin", locales: ["ja", "en"], categories: [], status: "active", hue: 0, passwordHash: SEED_PASSWORD_HASH },
  { id: "u-sasaki", name: "佐々木 遥", email: "sasaki@mirai-journal.jp", role: "admin", locales: ["ja"], categories: [], status: "active", hue: 5, passwordHash: SEED_PASSWORD_HASH },
  { id: "u-kobayashi", name: "小林 亮", email: "kobayashi@mirai-journal.jp", role: "editor", locales: ["ja"], categories: ["technology", "design"], status: "active", hue: 2, passwordHash: SEED_PASSWORD_HASH },
  { id: "u-emma", name: "Emma Hart", email: "emma@mirai-journal.jp", role: "viewer", locales: ["en"], categories: [], status: "invited", hue: 6, passwordHash: SEED_PASSWORD_HASH },
];

/** メールアドレス / ユーザー名 / メールローカル部 でアカウントを解決 */
export function findAccount(identifier: string, users: UserItem[] = seedUsers): UserItem | null {
  const id = identifier.trim().toLowerCase();
  if (!id) return null;
  return users.find((u) =>
    u.email.toLowerCase() === id ||
    u.name.toLowerCase() === id ||
    u.email.split("@")[0].toLowerCase() === id,
  ) ?? null;
}

export const seedMenus: MenuItem[] = miraiRaw.site.nav.map((n, i) => ({
  id: `mn-${i}`, label: n.label, slug: n.hash ?? n.page ?? "#", parentId: null, order: i,
}));

export const seedRedirects: RedirectItem[] = [
  { id: "r-1", from: "/blog/ai-distance", to: "/article.html?slug=feature", code: 301 },
  { id: "r-2", from: "/topics/design", to: "/category.html?category=design", code: 301 },
];

export const seedSavedViews: SavedView[] = [
  { id: "sv-1", name: "公開中の記事", query: { status: "live", cat: "", q: "", sort: "updated:desc", tag: "", limit: 10 }, favorite: true },
  { id: "sv-2", name: "下書き", query: { status: "draft", cat: "", q: "", sort: "updated:desc", tag: "", limit: 10 }, favorite: true },
  { id: "sv-3", name: "予約投稿", query: { status: "scheduled", cat: "", q: "", sort: "date:asc", tag: "", limit: 10 }, favorite: false },
];

export const seedWidgets: Widget[] = [
  { id: "w-1", key: "drafts", size: "regular" },
  { id: "w-2", key: "review", size: "regular" },
  { id: "w-3", key: "schedule", size: "regular" },
  { id: "w-4", key: "popular", size: "extended" },
  { id: "w-5", key: "comments", size: "regular" },
  { id: "w-6", key: "translation", size: "regular" },
  { id: "w-7", key: "build", size: "regular" },
  { id: "w-8", key: "lint", size: "regular" },
];

export const seedBuilds: BuildRecord[] = [
  { id: "bd-3", no: 2026111203, at: "2026-11-12T18:20:00", note: "site-data.js 更新 + 記事2件" },
  { id: "bd-2", no: 2026110502, at: "2026-11-05T09:05:00", note: "特集並び替え (ヒーロー: AIと暮らす時代)" },
  { id: "bd-1", no: 2026102801, at: "2026-10-28T12:40:00", note: "MIRAI JOURNAL 初回配信" },
];

export const seedActivity: ActivityItem[] = [
  { id: "ac-1", at: "2026-11-12T18:20:00", who: "編集部", action: "ビルド公開", targetType: "build", targetId: "bd-3", detail: "#2026111203 を配信" },
  { id: "ac-2", at: "2026-11-11T15:44:00", who: "佐々木 遥", action: "レビュー依頼", targetType: "post", targetId: "draft-reading-notes", detail: "読書記録を、あとから効く形に残す" },
  { id: "ac-3", at: "2026-11-05T09:05:00", who: "編集部", action: "特集並び替え", targetType: "page", targetId: "front", detail: "ヒーローを「AIと暮らす時代に…」に変更" },
  { id: "ac-4", at: "2026-10-28T09:00:00", who: "編集部", action: "記事公開", targetType: "post", targetId: "feature", detail: "AIと暮らす時代に、手放したくない「考える時間」" },
  { id: "ac-5", at: "2026-10-20T17:02:00", who: "編集部", action: "権限変更", targetType: "user", targetId: "u-kobayashi", detail: "小林 亮 → Author (テクノロジー/デザイン)" },
];

export const seedNotices: Notice[] = [
  { id: "n-1", kind: "success", title: "公開ジョブ完了", body: "site-data.js #2026111203 を配信しました", at: "2026-11-12T18:21:00", read: false },
  { id: "n-2", kind: "info", title: "レビュー依頼", body: "佐々木 遥さんが「読書記録を、あとから効く形に残す」のレビューを依頼しています", at: "2026-11-11T15:44:00", read: false },
  { id: "n-3", kind: "warning", title: "コメント承認待ち", body: "3件のコメントが承認待ちです", at: "2026-11-11T09:00:00", read: false },
  { id: "n-4", kind: "info", title: "予約公開", body: "「冬の光を部屋に招く、窓辺の整え方」11/20 07:00 に公開予定です", at: "2026-11-10T08:00:00", read: true },
];

export const seedComments: CommentItem[] = [
  { id: "cm-1", postId: "feature", author: "haruka", text: "「役割の境界線」の話、チームで試してみます。金曜チェックが特に良い。", status: "pending", createdAt: "2026-11-13T08:20:00" },
  { id: "cm-2", postId: "quiet-interface", author: "design_fan", text: "1:2:4 の余白の比、さっそく自分の画面に当てはめてみました。", status: "pending", createdAt: "2026-11-12T21:05:00" },
  { id: "cm-3", postId: "slow-morning", author: "moriko", text: "「できなかった日」を記録にする考え方、続けられそうです。", status: "pending", createdAt: "2026-11-12T12:40:00" },
  { id: "cm-4", postId: "local-energy", author: "chiiki", text: "千円単位の出資、うちの地域でも紹介したいです。", status: "approved", createdAt: "2026-11-11T07:55:00" },
  { id: "cm-5", postId: "feature", author: "anon", text: "詳しくはプロフィールのリンクへ→", status: "spam", createdAt: "2026-11-10T23:30:00" },
];