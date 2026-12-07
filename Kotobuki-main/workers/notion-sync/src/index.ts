/* ============================================================
   kotobuki-notion-sync — Notion 既存DB → Kotobuki 下書き の全自動同期
   Cron (5分毎) で Notion DB をポーリングし、ステータスが Ready の行を
   Markdown 化して BFF (api.mgtc.jp) の POST /cms/posts へ下書き保存する。
   BFF とは API + サービストークン (INTEGRATION_TOKEN) でのみ連携し、
   D1 を直接触らない (ゲート6' Workers完結方式の原則を維持)。
   Notion AI は使わない。使うのは無料の Notion API のみ。
   画像 (Notion アップロード分) は一時URL (署名付き・1時間で失効) のままでは
   記事に残せないため、同期時に実物をダウンロードして BFF のメディアとして
   永続化し、本文からはメディアIDで参照する (外部URL画像はそのまま)。
   ============================================================ */

export interface Env {
  NOTION_TOKEN: string;        // Secret: Notion 内部インテグレーションのトークン
  INTEGRATION_TOKEN: string;   // Secret: BFF と共有するサービストークン
  NOTION_DATABASE_ID: string;  // Var: 対象の既存DB
  BFF_BASE?: string;           // Var: 既定 https://api.mgtc.jp
  // プロパティ名の上書き (任意)。未設定なら候補名リストで吸収する
  PROP_STATUS?: string;
  PROP_SLUG?: string;
  PROP_CATEGORY?: string;
  PROP_TAGS?: string;
  PROP_EXCERPT?: string;
  PROP_AUTHOR?: string;
  PROP_KOTOBUKI_ID?: string;
  READY_VALUES?: string;       // カンマ区切り。既定 "Ready,連携待ち,送る"
  SYNCED_VALUE?: string;       // 書き戻すステータス値。既定 "Synced"
  PUBLISHED_VALUE?: string;    // 公開済み行のステータス値。既定 "公開済み"。編集されれば公開状態のまま再アップロードする
}

const NOTION_API = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";

const CANDIDATES = {
  status: ["Status", "ステータス", "状態"],
  slug: ["Slug", "スラッグ", "slug"],
  category: ["Category", "カテゴリ", "カテゴリー"],
  tags: ["Tags", "タグ", "tags"],
  excerpt: ["Excerpt", "抜粋", "概要", "Description", "説明"],
  author: ["Author", "著者", "Byline", "bylines"],
  kotobukiId: ["KotobukiID", "Kotobuki ID", "連携ID", "kotobuki_id"],
} as const;

/* ---------------- Notion API ---------------- */

async function notionFetch(env: Env, path: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(`${NOTION_API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.NOTION_TOKEN}`,
      "notion-version": NOTION_VERSION,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Notion API ${path} failed: ${res.status} ${text.slice(0, 300)}`);
  }
  return res.json();
}

function pickProp(props: Record<string, any>, override: string | undefined, candidates: readonly string[]): [string, any] | null {
  if (override && props[override]) return [override, props[override]];
  for (const name of candidates) if (props[name]) return [name, props[name]];
  return null;
}

function richTextPlain(rt: any[] | undefined): string {
  return (rt ?? []).map((t) => t.plain_text ?? "").join("");
}

function propText(prop: any): string {
  if (!prop) return "";
  switch (prop.type) {
    case "title": return richTextPlain(prop.title);
    case "rich_text": return richTextPlain(prop.rich_text);
    case "select": return prop.select?.name ?? "";
    case "status": return prop.status?.name ?? "";
    case "multi_select": return ""; // 配列用は propTags で処理
    case "people": return (prop.people ?? []).map((p: any) => p.name ?? "").filter(Boolean).join(", ");
    case "url": return prop.url ?? "";
    case "email": return prop.email ?? "";
    case "number": return prop.number != null ? String(prop.number) : "";
    case "formula": return prop.formula?.string ?? "";
    case "rollup": return "";
    default: return "";
  }
}

function propTags(prop: any): string[] {
  if (!prop) return [];
  if (prop.type === "multi_select") return (prop.multi_select ?? []).map((o: any) => o.name).filter(Boolean);
  if (prop.type === "select" && prop.select?.name) return [prop.select.name];
  return [];
}

/* ---------------- ブロック → Markdown ---------------- */

export function richTextToMd(rt: any[] | undefined): string {
  return (rt ?? []).map((t) => {
    let s: string = t.plain_text ?? "";
    if (!s) return "";
    const ann = t.annotations ?? {};
    if (ann.code) s = `\`${s}\``;
    else {
      if (ann.bold) s = `**${s}**`;
      if (ann.italic) s = `*${s}*`;
      if (ann.strikethrough) s = `~~${s}~~`;
    }
    const href = t.href ?? t.text?.link?.url;
    if (href) s = `[${s}](${href})`;
    return s;
  }).join("");
}

export function blocksToMd(blocks: any[]): string {
  const lines: string[] = [];
  let numbered = 0;
  let inTable = false;
  for (const b of blocks) {
    const d = b[b.type] ?? {};
    if (b.type !== "numbered_list_item") numbered = 0;
    if (b.type !== "table_row") inTable = false;
    switch (b.type) {
      case "paragraph": {
        const t = richTextToMd(d.rich_text);
        if (t) lines.push(t, "");
        break;
      }
      case "heading_1": lines.push(`# ${richTextToMd(d.rich_text)}`, ""); break;
      case "heading_2": lines.push(`## ${richTextToMd(d.rich_text)}`, ""); break;
      case "heading_3": lines.push(`### ${richTextToMd(d.rich_text)}`, ""); break;
      case "bulleted_list_item": lines.push(`- ${richTextToMd(d.rich_text)}`); break;
      case "numbered_list_item": numbered += 1; lines.push(`${numbered}. ${richTextToMd(d.rich_text)}`); break;
      case "to_do": lines.push(`- [${d.checked ? "x" : " "}] ${richTextToMd(d.rich_text)}`); break;
      case "quote": lines.push(`> ${richTextToMd(d.rich_text)}`, ""); break;
      case "callout": lines.push(`> ${richTextToMd(d.rich_text)}`, ""); break;
      case "code": lines.push("```" + ((d.language ?? "") === "plain text" ? "text" : (d.language ?? "")), richTextPlain(d.rich_text), "```", ""); break;
      case "divider": lines.push("---", ""); break;
      case "image": {
        const url = d.type === "external" ? d.external?.url : d.file?.url;
        const caption = richTextPlain(d.caption);
        // コンソールの figure 形式 ![alt](url "caption") に合わせる (Notion には alt 欄がないため caption を両方に使う)
        if (url) lines.push(caption ? `![${caption}](${url} "${caption}")` : `![](${url})`, "");
        break;
      }
      case "table_row": {
        const cells = (d.cells ?? []).map((c: any[]) => richTextToMd(c).replace(/\|/g, "\\|"));
        lines.push(`| ${cells.join(" | ")} |`);
        // GFM の表として認識させるため、先頭行 (ヘッダー) の直後に区切り行を入れる
        if (!inTable) { lines.push(`| ${cells.map(() => "---").join(" | ")} |`); inTable = true; }
        break;
      }
      case "toggle":
      case "synced_block":
        if (richTextToMd(d.rich_text)) lines.push(richTextToMd(d.rich_text), "");
        break;
      default:
        if (d.rich_text) { const t = richTextToMd(d.rich_text); if (t) lines.push(t, ""); }
        break;
    }
    // 子ブロックはインデントせず本文として続ける (見出し配下等を自然に取り込む)
    if (Array.isArray(b.__children) && b.__children.length) {
      const childMd = blocksToMd(b.__children);
      if (childMd) lines.push(childMd);
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function fetchBlocks(env: Env, blockId: string, depth = 0): Promise<any[]> {
  if (depth > 3) return [];
  const out: any[] = [];
  let cursor: string | undefined;
  do {
    const q = cursor ? `?start_cursor=${cursor}` : "";
    const page = await notionFetch(env, `/blocks/${blockId}/children${q}`);
    for (const b of page.results ?? []) {
      if (b.has_children) b.__children = await fetchBlocks(env, b.id, depth + 1);
      out.push(b);
    }
    cursor = page.has_more ? page.next_cursor : undefined;
  } while (cursor);
  return out;
}

/* Newsblog のカテゴリ: Notion では表示名で選ばせ、BFF へは ID で渡す */
const CATEGORY_NAME_TO_ID: Record<string, string> = {
  "テクノロジー": "technology",
  "デザイン": "design",
  "プロジェクト": "projects",
  "アイデア": "ideas",
};

/* ---------------- 同期本体 ---------------- */

function slugifyFallback(pageId: string): string {
  return `notion-${pageId.replace(/-/g, "").slice(0, 8)}`;
}

function sanitizeSlug(raw: string, pageId: string): string {
  const s = raw.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
  return /^[a-z0-9][a-z0-9-]*$/.test(s) && s.length >= 2 ? s : slugifyFallback(pageId);
}

async function bffFetch(env: Env, path: string, init: RequestInit = {}): Promise<Response> {
  const base = (env.BFF_BASE ?? "https://api.mgtc.jp").replace(/\/$/, "");
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.INTEGRATION_TOKEN}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

/* ---------------- 画像の永続化 ----------------
   Notion にアップロードされた画像 (type: "file") の URL は署名付き一時URLで、
   1時間で失効するうえ、ブログ描画が付ける srcset パラメータで署名が壊れて
   表示すらできない。そのため同期時に実物をダウンロードし、BFF のメディア
   (data URI) として登録して、本文からはメディアIDで参照する。
   メディアIDは Notion のファイルUUIDから決定的に作るため、再同期しても
   重複登録にならず、生成される本文 (メディアID参照) も毎回同一になる。 */

interface MediaCtx { loaded: boolean; ids: Set<string>; names: Set<string> }

function newMediaCtx(): MediaCtx { return { loaded: false, ids: new Set(), names: new Set() }; }

async function loadMediaCtx(env: Env, ctx: MediaCtx): Promise<void> {
  if (ctx.loaded) return;
  const res = await bffFetch(env, "/cms/media");
  if (!res.ok) throw new Error(`BFF media list failed ${res.status}`);
  const rows = ((await res.json()).data ?? []) as any[];
  for (const m of rows) { if (m?.id) ctx.ids.add(String(m.id)); if (m?.name) ctx.names.add(String(m.name)); }
  ctx.loaded = true;
}

const MIME_BY_EXT: Record<string, string> = {
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  gif: "image/gif", webp: "image/webp", avif: "image/avif",
};

function bufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

async function persistNotionImage(env: Env, ctx: MediaCtx, fileUrl: string, caption: string): Promise<string> {
  // URL 形式: https://prod-files-secure.s3.../<workspace-id>/<file-id>/<filename>?<署名>
  const segs = new URL(fileUrl).pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  const filename = segs[segs.length - 1] ?? "image";
  // ファイルIDはファイル名の直前のパス要素 (先頭はワークスペースIDなので使わない)
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const uuid = (segs.length >= 2 && UUID_RE.test(segs[segs.length - 2])) ? segs[segs.length - 2]
    : ([...segs].reverse().find((s) => UUID_RE.test(s)) ?? "");
  const mediaId = uuid ? `notion-${uuid}` : `notion-${filename.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
  await loadMediaCtx(env, ctx);
  if (ctx.ids.has(mediaId)) return mediaId;

  const dl = await fetch(fileUrl);
  if (!dl.ok) throw new Error(`image download failed ${dl.status}: ${filename}`);
  const buf = await dl.arrayBuffer();
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const mime = dl.headers.get("content-type")?.split(";")[0]?.trim() || MIME_BY_EXT[ext] || "application/octet-stream";
  const dataUri = `data:${mime};base64,${bufferToBase64(buf)}`;

  let name = filename;
  if (ctx.names.has(name)) name = `${uuid.slice(0, 8)}-${filename}`;
  const created = await bffFetch(env, "/cms/media", {
    method: "POST",
    body: JSON.stringify({ id: mediaId, name, alt: caption ?? "", url: dataUri }),
  });
  if (!created.ok) {
    // 競合などで既に存在する場合はそれを使う。それ以外は失敗として投げ、
    // 一時URLのまま保存してしまう事故を防ぐ (この行は Synced にせず再試行する)
    ctx.loaded = false;
    await loadMediaCtx(env, ctx);
    if (ctx.ids.has(mediaId)) return mediaId;
    const txt = await created.text().catch(() => "");
    throw new Error(`BFF media create failed ${created.status}: ${txt.slice(0, 200)}`);
  }
  ctx.ids.add(mediaId); ctx.names.add(name);
  return mediaId;
}

async function persistImagesInBlocks(env: Env, ctx: MediaCtx, blocks: any[]): Promise<void> {
  for (const b of blocks) {
    if (b.type === "image") {
      const d = b[b.type] ?? {};
      if (d.type === "file" && d.file?.url) {
        d.file.url = await persistNotionImage(env, ctx, d.file.url, richTextPlain(d.caption));
      }
    }
    if (Array.isArray(b.__children) && b.__children.length) {
      await persistImagesInBlocks(env, ctx, b.__children);
    }
  }
}

async function writeBack(env: Env, page: any, postId: string, syncedValue: string): Promise<void> {
  const props = page.properties ?? {};
  const patch: Record<string, any> = {};
  const kid = pickProp(props, env.PROP_KOTOBUKI_ID, CANDIDATES.kotobukiId);
  if (kid) {
    const [name, prop] = kid;
    if (prop.type === "rich_text") patch[name] = { rich_text: [{ type: "text", text: { content: postId } }] };
    else if (prop.type === "title") patch[name] = { title: [{ type: "text", text: { content: postId } }] };
  }
  const st = pickProp(props, env.PROP_STATUS, CANDIDATES.status);
  if (st) {
    const [name, prop] = st;
    if (prop.type === "status") patch[name] = { status: { name: syncedValue } };
    else if (prop.type === "select") patch[name] = { select: { name: syncedValue } };
  }
  if (!Object.keys(patch).length) return;
  try {
    await notionFetch(env, `/pages/${page.id}`, { method: "PATCH", body: JSON.stringify({ properties: patch }) });
  } catch (e) {
    // 書き戻し失敗は同期の成否にしない (次回は BFF 側の存在確認で重複を防ぐ)
    console.log(`writeBack failed for ${page.id}: ${String(e).slice(0, 200)}`);
  }
}

/* ---------- Markdown → ブロック (コンソール src/blog.ts から移植) ----------
   BFF は bodyMd から bodyBlocks を生成しないため、コンソール保存と同一結果になるよう
   同期側でも bodyBlocks を作って一緒に送る。変換規則はコンソールと完全一致させる。 */
function inlineToBlog(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1") // リンクはテキストに (本文はリンク非対応)
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2"); // 単一*強調は解除 (**は保持)
}

function markdownToBlocks(md: string): any[] {
  const lines = md.split("\n");
  const blocks: any[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim() || "text";
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) { buf.push(lines[i]); i++; }
      i++;
      blocks.push({ type: "code", lang, code: buf.join("\n") });
      continue;
    }
    if (line.startsWith(":::notice")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(":::")) { buf.push(lines[i]); i++; }
      i++;
      blocks.push({ type: "quote", text: inlineToBlog(buf.join(" ")) });
      continue;
    }
    const h = line.match(/^(#{2,4})\s+(.*)/);
    if (h) {
      blocks.push({ type: h[1].length === 2 ? "h2" : h[1].length === 3 ? "h3" : "h4", text: inlineToBlog(h[2]) });
      i++; continue;
    }
    if (line.startsWith("> ")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) { buf.push(lines[i].slice(2)); i++; }
      let cite: string | undefined;
      if (buf.length > 1 && /^(—|--)\s*/.test(buf[buf.length - 1])) {
        cite = buf.pop()!.replace(/^(—|--)\s*/, "");
      }
      blocks.push({ type: "quote", text: inlineToBlog(buf.join(" ")), ...(cite ? { cite } : {}) });
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) { items.push(inlineToBlog(lines[i].replace(/^[-*]\s+/, ""))); i++; }
      blocks.push({ type: "list", order: false, items });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) { items.push(inlineToBlog(lines[i].replace(/^\d+\.\s+/, ""))); i++; }
      blocks.push({ type: "list", order: true, items });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const splitRow = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => inlineToBlog(c.trim()));
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) { rows.push(splitRow(lines[i])); i++; }
      blocks.push({ type: "table", header, rows });
      continue;
    }
    const img = line.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (img) {
      blocks.push({ type: "figure", image: img[2], alt: img[1], ...(img[3] ? { caption: img[3] } : {}) });
      i++; continue;
    }
    const buf: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{2,4}\s|>|[-*]\s|\d+\.\s|```|:::|!\[)/.test(lines[i])
      && !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes("-"))) { buf.push(lines[i]); i++; }
    blocks.push({ type: "p", text: inlineToBlog(buf.join("\n")) });
  }
  return blocks;
}

async function buildFields(env: Env, page: any, mediaCtx: MediaCtx): Promise<{ title: string; fields: Record<string, any> }> {
  const props = page.properties ?? {};
  const titleEntry = Object.entries(props).find(([, p]: any) => p.type === "title");
  const title = titleEntry ? propText(titleEntry[1]) : "";
  const blocks = await fetchBlocks(env, page.id);
  await persistImagesInBlocks(env, mediaCtx, blocks);
  const catProp = pickProp(props, env.PROP_CATEGORY, CANDIDATES.category);
  const tagsProp = pickProp(props, env.PROP_TAGS, CANDIDATES.tags);
  const exProp = pickProp(props, env.PROP_EXCERPT, CANDIDATES.excerpt);
  const authorProp = pickProp(props, env.PROP_AUTHOR, CANDIDATES.author);
  const author = authorProp ? propText(authorProp[1]) : "";
  const rawCategory = catProp ? propText(catProp[1]) : "";
  return {
    title,
    fields: {
      bodyMd: blocksToMd(blocks),
      bodyBlocks: markdownToBlocks(blocksToMd(blocks)),
      excerpt: exProp ? propText(exProp[1]) : "",
      category: rawCategory ? (CATEGORY_NAME_TO_ID[rawCategory] ?? rawCategory) : null,
      tags: tagsProp ? propTags(tagsProp[1]) : [],
      bylines: author ? [author] : [],
    },
  };
}

// 空行の有無だけの差 (BFF と同期で異なる空行の付け方の規約差) を同一視する。
// コードフェンス内の空行は内容の一部としてそのまま比較する。
function mdEq(a: string, b: string): boolean {
  const strip = (md: string) => {
    let inFence = false;
    return md.split("\n").filter((line) => {
      if (line.startsWith("```")) inFence = !inFence;
      return inFence || line.trim() !== "";
    }).join("\n");
  };
  return strip(a) === strip(b);
}

function sameContent(existing: any, title: string, fields: Record<string, any>): boolean {
  const arrEq = (a: any, b: any) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  return (existing.title ?? "") === title
    && (existing.excerpt ?? "") === (fields.excerpt ?? "")
    && mdEq(existing.bodyMd ?? "", fields.bodyMd ?? "")
    // bodyMd と bodyBlocks の不整合 (例: コンソールでブロックだけ編集された) も検出して自己修復する
    && JSON.stringify(existing.bodyBlocks ?? []) === JSON.stringify(fields.bodyBlocks ?? [])
    && (existing.category ?? null) === (fields.category ?? null)
    && arrEq(existing.tags, fields.tags)
    && arrEq(existing.bylines, fields.bylines);
}

export async function syncAll(env: Env): Promise<{ checked: number; created: number; updated: number; skipped: number; errors: string[] }> {
  const readyValues = (env.READY_VALUES ?? "Ready,連携待ち,送る").split(",").map((s) => s.trim()).filter(Boolean);
  const syncedValue = env.SYNCED_VALUE ?? "Synced";
  const publishedValue = env.PUBLISHED_VALUE ?? "公開済み";
  const result = { checked: 0, created: 0, updated: 0, skipped: 0, errors: [] as string[] };

  // ステータスプロパティ名はDB定義から確定させる (status / select 両対応)
  const db = await notionFetch(env, `/databases/${env.NOTION_DATABASE_ID}`);
  const dbProps: Record<string, any> = db.properties ?? {};
  const statusEntry = pickProp(dbProps, env.PROP_STATUS, CANDIDATES.status);
  const statusOptions: string[] = statusEntry
    ? ((statusEntry[1].status?.options ?? statusEntry[1].select?.options ?? []) as any[]).map((o: any) => o.name)
    : [];
  // DBに存在しない選択肢をフィルタに入れると Notion が 400 を返すため、実在する選択肢だけを使う
  const readyEffective = statusOptions.length ? readyValues.filter((v) => statusOptions.includes(v)) : readyValues;

  const queryPages = async (values: string[]): Promise<any[]> => {
    if (!statusEntry || !values.length) return [];
    const [name, prop] = statusEntry;
    const filter = prop.type === "status"
      ? { or: values.map((v) => ({ property: name, status: { equals: v } })) }
      : { or: values.map((v) => ({ property: name, select: { equals: v } })) };
    const pages: any[] = [];
    let cursor: string | undefined;
    do {
      const body: any = { page_size: 20, filter };
      if (cursor) body.start_cursor = cursor;
      const query = await notionFetch(env, `/databases/${env.NOTION_DATABASE_ID}/query`, {
        method: "POST", body: JSON.stringify(body),
      });
      pages.push(...(query.results ?? []));
      cursor = query.has_more ? query.next_cursor : undefined;
    } while (cursor);
    return pages;
  };

  const mediaCtx = newMediaCtx();
  const processPage = async (page: any, mode: "ready" | "synced"): Promise<void> => {
    result.checked += 1;
    const props = page.properties ?? {};
    const titleEntry = Object.entries(props).find(([, p]: any) => p.type === "title");
    const title = titleEntry ? propText(titleEntry[1]) : "";
    if (!title) { result.skipped += 1; return; }

    const kidProp = pickProp(props, env.PROP_KOTOBUKI_ID, CANDIDATES.kotobukiId);
    const kid = kidProp ? propText(kidProp[1]).trim() : "";
    const slugProp = pickProp(props, env.PROP_SLUG, CANDIDATES.slug);
    const slug = sanitizeSlug(slugProp ? propText(slugProp[1]) : "", page.id);
    const targetId = kid || slug;

    let existingRes: Response;
    try {
      existingRes = await bffFetch(env, `/cms/posts/${encodeURIComponent(targetId)}`);
    } catch (e) {
      throw new Error(`BFF GET ${targetId} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!existingRes.ok && existingRes.status !== 404) {
      throw new Error(`BFF get failed ${existingRes.status}`);
    }
    if (existingRes.status === 404) {
      if (mode === "synced") { result.errors.push(`${page.id}: Kotobuki post ${targetId} not found (skipped update)`); return; }
      let fields: Record<string, any>;
      try {
        ({ fields } = await buildFields(env, page, mediaCtx));
      } catch (e) {
        throw new Error(`Notion blocks ${page.id} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
      const created = await bffFetch(env, "/cms/posts", {
        method: "POST",
        body: JSON.stringify({ id: targetId, title, ...fields, status: "draft", origin: "notion" }),
      });
      if (created.status === 409) { await writeBack(env, page, targetId, syncedValue); result.skipped += 1; return; }
      if (!created.ok) {
        const t = await created.text().catch(() => "");
        throw new Error(`BFF create failed ${created.status}: ${t.slice(0, 200)}`);
      }
      await writeBack(env, page, targetId, syncedValue);
      result.created += 1;
      return;
    }

    const existing = (await existingRes.json()).data ?? {};
    let fields: Record<string, any>;
    try {
      ({ fields } = await buildFields(env, page, mediaCtx));
    } catch (e) {
      throw new Error(`Notion blocks ${page.id} failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (sameContent(existing, title, fields)) {
      if (mode === "ready") await writeBack(env, page, targetId, syncedValue);
      result.skipped += 1;
      return;
    }
    // 内容に差分があれば更新する。PUT は status を変更しないため、公開済み記事は公開のまま内容だけ差し替わる
    const updated = await bffFetch(env, `/cms/posts/${encodeURIComponent(targetId)}`, {
      method: "PUT",
      body: JSON.stringify({ title, ...fields }),
    });
    if (!updated.ok) {
      const t = await updated.text().catch(() => "");
      throw new Error(`BFF update failed ${updated.status}: ${t.slice(0, 200)}`);
    }
    if (mode === "ready") await writeBack(env, page, targetId, syncedValue);
    result.updated += 1;
  };

  for (const page of await queryPages(readyEffective)) {
    try { await processPage(page, "ready"); }
    catch (e) { result.errors.push(`${page.id}: ${String(e).slice(0, 200)}`); }
  }
  // Synced 済みの行も、Notion 側が編集されていれば内容を再アップロードする
  if (statusOptions.includes(syncedValue)) {
    for (const page of await queryPages([syncedValue])) {
      try { await processPage(page, "synced"); }
      catch (e) { result.errors.push(`${page.id}: ${String(e).slice(0, 200)}`); }
    }
  }
  // 公開済みの行も同様に再アップロードする (PUT は status を含まないため公開状態・公開日は維持される)
  if (statusOptions.includes(publishedValue)) {
    for (const page of await queryPages([publishedValue])) {
      try { await processPage(page, "synced"); }
      catch (e) { result.errors.push(`${page.id}: ${String(e).slice(0, 200)}`); }
    }
  }
  return result;
}

/* ---------------- Worker エントリ ---------------- */

export default {
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      const r = await syncAll(env);
      console.log(`notion-sync: checked=${r.checked} created=${r.created} updated=${r.updated} skipped=${r.skipped} errors=${r.errors.length}`);
      for (const e of r.errors) console.log(`notion-sync error: ${e}`);
    })());
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return new Response("ok", { status: 200 });
    if (url.pathname === "/sync" && request.method === "POST") {
      const header = request.headers.get("authorization") ?? "";
      if (header !== `Bearer ${env.INTEGRATION_TOKEN}`) return new Response("unauthorized", { status: 401 });
      const r = await syncAll(env);
      return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("not found", { status: 404 });
  },
};
