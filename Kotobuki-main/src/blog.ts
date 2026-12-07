/* ============================================================
   MIRAI JOURNAL (Blogsiteproject) 連携モジュール
   - 本文ブロック配列 ↔ Markdown 相互変換
   - CMS状態 → site-data.js 生成 / 取込
   ============================================================ */
import type { Byline, MediaItem, MenuItem, Post, Term } from "./types";

declare global {
  interface Window { __KOTOBUKI_SITE_DATA__?: RawSiteData; }
}

export type Block =
  | { type: "p"; text: string }
  | { type: "h2" | "h3" | "h4"; text: string }
  | { type: "list"; order: boolean; items: string[] }
  | { type: "quote"; text: string; cite?: string }
  | { type: "code"; lang: string; code: string }
  | { type: "figure"; image: string; alt: string; caption?: string }
  | { type: "table"; header: string[]; rows: string[][] };

export interface RawArticle {
  id: string;
  featured?: boolean;
  category: string;
  title: string;
  excerpt: string;
  author: string;
  date: string;
  image: string;
  imageAlt: string;
  content: Block[];
}

export interface SiteConfig {
  name: string;
  shortName: string;
  tagline: string;
  copyright: string;
  nav: { label: string; hash?: string; page?: string }[];
  legal: { label: string; href: string }[];
  contact: { label: string; hash?: string; page?: string };
  featuredOrder: string[];
  blogTokens: BlogTokens;
  prSlots?: { article: string; home: string };
}

export interface BlogTokens {
  accent: string;
  surfaceTint: string;
  inkPrimary: string;
  radiusMedia: number;
  fontDisplay: string;
  fontBody: string;
}

export const DEFAULT_BLOG_TOKENS: BlogTokens = {
  accent: "#0071e3",
  surfaceTint: "#f5f5f7",
  inkPrimary: "#1d1d1f",
  radiusMedia: 12,
  fontDisplay: "Inter Tight",
  fontBody: "Inter",
};

export interface RawSiteData {
  site: {
    name: string; shortName: string; tagline: string;
    nav: { label: string; hash?: string; page?: string }[];
    legal: { label: string; href: string }[];
    contact: { label: string; hash?: string; page?: string };
    copyright: string;
    prSlots?: { article: string; home: string };
  };
  categories: Record<string, string>;
  categoryDescriptions: Record<string, string>;
  authorProfiles: Record<string, { role: string; bio: string; image: string; imageAlt: string }>;
  media: Record<string, string>;
  articles: RawArticle[];
}

const DEFAULT_PORTRAIT = "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&q=85";
const FALLBACK_IMAGES = [
  "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1200&q=85",
];

export function mediaUrlFor(item: MediaItem | undefined, seed = 0): string {
  if (item?.dataUrl && /^https?:/.test(item.dataUrl)) return item.dataUrl;
  return FALLBACK_IMAGES[seed % FALLBACK_IMAGES.length];
}

/* ---------- ブロック → Markdown (CMSエディタ用) ---------- */
export function blocksToMarkdown(blocks: Block[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case "p": out.push(b.text); break;
      case "h2": out.push(`## ${b.text}`); break;
      case "h3": out.push(`### ${b.text}`); break;
      case "h4": out.push(`#### ${b.text}`); break;
      case "list": out.push(b.items.map((it, i) => (b.order ? `${i + 1}. ${it}` : `- ${it}`)).join("\n")); break;
      case "quote": out.push(`> ${b.text}${b.cite ? `\n> — ${b.cite}` : ""}`); break;
      case "code": out.push(`\`\`\`${b.lang || "text"}\n${b.code}\n\`\`\``); break;
      case "figure": out.push(`![${b.alt}](${b.image}${b.caption ? ` "${b.caption}"` : ""})`); break;
      case "table": out.push([`| ${b.header.join(" | ")} |`, `| ${b.header.map(() => "---").join(" | ")} |`, ...b.rows.map((r) => `| ${r.join(" | ")} |`)].join("\n")); break;
    }
  }
  return out.join("\n\n");
}

/* ---------- Markdown → ブロック (site-data.js 出力用) ---------- */
function inlineToBlog(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1") // リンクはテキストに (本文はリンク非対応)
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1$2"); // 単一*強調は解除 (**は保持)
}

export function markdownToBlocks(md: string, resolve?: (src: string) => string | null): Block[] {
  const lines = md.split("\n");
  const blocks: Block[] = [];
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
      blocks.push({ type: "figure", image: resolve?.(img[2]) ?? img[2], alt: img[1], ...(img[3] ? { caption: img[3] } : {}) });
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

/* ---------- CMS状態 → RawSiteData ---------- */
export function generateSiteData(input: {
  posts: Post[]; media: MediaItem[]; terms: Term[]; bylines: Byline[];
  menus: MenuItem[]; siteConfig: SiteConfig; includeDraftIds?: string[];
}): RawSiteData {
  const { posts, media, terms, bylines, menus, siteConfig, includeDraftIds } = input;
  const cats = terms.filter((t) => t.kind === "category" && !t.parentId).sort((a, b) => a.order - b.order);
  const categories: Record<string, string> = {};
  const categoryDescriptions: Record<string, string> = {};
  cats.forEach((c) => { categories[c.id] = c.name; if (c.desc) categoryDescriptions[c.id] = c.desc; });

  const authorProfiles: RawSiteData["authorProfiles"] = {};
  bylines.forEach((b) => {
    authorProfiles[b.name] = { role: b.role, bio: b.bio, image: b.image && /^https?:/.test(b.image) ? b.image : DEFAULT_PORTRAIT, imageAlt: `${b.name}のプロフィール写真` };
  });

  const mediaMap: Record<string, string> = {};
  media.forEach((m, idx) => { mediaMap[m.name] = mediaUrlFor(m, idx); });
  const resolve = (src: string): string | null => {
    const m = src.match(/^\/media\/([^/]+)\//);
    const item = m ? media.find((x) => x.id === m[1]) : undefined;
    return item ? mediaUrlFor(item) : null;
  };

  const visible = posts.filter((p) => p.kind === "post" && (p.status === "live" || includeDraftIds?.includes(p.id)));
  const rank = (p: Post) => {
    const idx = siteConfig.featuredOrder.indexOf(p.id);
    return p.featured ? (idx >= 0 ? idx : 900) : 1000;
  };
  const sorted = [...visible].sort((a, b) => rank(a) - rank(b) || (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt));

  const articles: RawArticle[] = sorted.map((p) => {
    const fm = media.find((m) => m.id === p.featuredId);
    const author = bylines.find((b) => b.id === p.bylines[0])?.name ?? "編集部";
    const d = new Date(p.publishedAt ?? p.updatedAt);
    const date = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
    return {
      id: p.slug,
      ...(p.featured ? { featured: true } : {}),
      category: categories[p.category] ? p.category : cats[0]?.id ?? "ideas",
      title: p.title,
      excerpt: p.excerpt,
      author,
      date,
      image: mediaUrlFor(fm, p.title.length),
      imageAlt: fm?.alt || p.title,
      content: markdownToBlocks(p.body, resolve),
    };
  });

  const nav = menus.slice().sort((a, b) => a.order - b.order).map((m) =>
    m.slug.startsWith("#") ? { label: m.label, hash: m.slug } : { label: m.label, page: m.slug });

  return {
    site: {
      name: siteConfig.name, shortName: siteConfig.shortName, tagline: siteConfig.tagline,
      nav: nav.length ? nav : siteConfig.nav,
      legal: siteConfig.legal, contact: siteConfig.contact, copyright: siteConfig.copyright,
      prSlots: {
        article: siteConfig.prSlots?.article ?? "",
        home: siteConfig.prSlots?.home ?? "",
      },
    },
    categories, categoryDescriptions, authorProfiles, media: mediaMap, articles,
  };
}

/* ---------- site-data.js シリアライズ (ドロップイン差し替え用) ---------- */
const API_TAIL = `
  const D = window.__CMS_RAW__ || raw;
  function byDateDesc(items) { return [...items].sort((a, b) => (b.date || "").localeCompare(a.date || "")); }
  function all() { return byDateDesc(D.articles); }
  function byId(id) { return D.articles.find((item) => item.id === id) || null; }
  function featured() { return D.articles.find((item) => item.featured) || D.articles[0]; }
  function featuredStories() { const lead = featured(); return D.articles.filter((item) => item.featured && item.id !== lead.id).slice(0, 2); }
  function inCategory(category) { if (!category || category === "all") return byDateDesc(D.articles); return byDateDesc(D.articles.filter((item) => item.category === category)); }
  function relatedOf(article, limit) { const others = D.articles.filter((item) => item.id !== article.id); return others.filter((item) => item.category === article.category).concat(others.filter((item) => item.category !== article.category)).slice(0, limit || 3); }
  function bodyText(article) { return article.content.map((block) => { if (block.type === "figure") return ""; if (block.type === "code") return block.code; if (block.type === "list") return block.items.join(""); return (block.text || "") + (block.cite || ""); }).join(""); }
  function categoryList() { return Object.keys(D.categories).map((id) => ({ id: id, label: D.categories[id], description: (D.categoryDescriptions || {})[id] })); }
  return { site: D.site, categoryList: categoryList, categories: D.categories, categoryDescriptions: D.categoryDescriptions, authorProfiles: D.authorProfiles, media: D.media, all: all, byId: byId, featured: featured, featuredStories: featuredStories, inCategory: inCategory, relatedOf: relatedOf, bodyText: bodyText };
})();
`;

export function serializeSiteDataJs(raw: RawSiteData, buildNo?: number): string {
  return `/* =============================================================
   site-data.js — MIRAI JOURNAL コンテンツデータ
   Generated by Kotobuki CMS${buildNo ? ` (build #${buildNo})` : ""} / ${new Date().toISOString()}
   Blogsiteproject の js/site-data.js と差し替えて使用します。
   ============================================================= */
window.SiteData = (function () {
  "use strict";
  const raw = ${JSON.stringify(raw, null, 2)};
${API_TAIL}`;
}

/* ---------- site-data.js 取込 (解析) ---------- */
export function parseSiteDataJs(code: string): RawSiteData | null {
  try {
    const w: Record<string, unknown> = {};
    new Function("window", code)(w);
    const api = w.SiteData as { all?: () => RawArticle[]; site?: RawSiteData["site"]; categories?: Record<string, string>; categoryDescriptions?: Record<string, string>; authorProfiles?: RawSiteData["authorProfiles"]; media?: Record<string, string> } | undefined;
    if (!api?.all || !api.site) return null;
    return {
      site: api.site,
      categories: api.categories ?? {},
      categoryDescriptions: api.categoryDescriptions ?? {},
      authorProfiles: api.authorProfiles ?? {},
      media: api.media ?? {},
      articles: api.all(),
    };
  } catch {
    return null;
  }
}

/* ---------- 読者面トークン → CSS (プレビュー注入 / 書き出し用) ---------- */
export function blogTokensCss(t: BlogTokens): string {
  return `:root {
  --color-accent: ${t.accent};
  --color-focus-ring: ${t.accent};
  --color-surface-tint: ${t.surfaceTint};
  --color-ink-primary: ${t.inkPrimary};
  --radius-media: ${t.radiusMedia}px;
  --type-font-display: "${t.fontDisplay}", "Noto Sans JP", sans-serif;
  --type-font-body: "${t.fontBody}", "Noto Sans JP", system-ui, sans-serif;
}`;
}