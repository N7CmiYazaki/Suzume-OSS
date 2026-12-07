import { blocksToMarkdown, markdownToBlocks, type Block, type SiteConfig } from "../blog";
import type { Byline, BuildRecord, MediaItem, Post, Term } from "../types";

/* ================= BFF /cms/* のデータ形 (workers/bff/openapi.json) ================= */

export interface ApiPost {
  id: string;
  kind: "post" | "page";
  title: string;
  eyebrow: string;
  excerpt: string;
  bodyBlocks: unknown[];
  bodyMd: string | null;
  sanitizedHtml: string | null;
  featured: boolean;
  featuredRank: number | null;
  category: string | null;
  tags: string[];
  locale: string;
  translationOf: string | null;
  bylines: string[];
  status: Post["status"];
  publishedAt: string | null;
  scheduledAt: string | null;
  updatedAt: string;
  views: number;
  noindex: boolean;
  canonical: string;
  featuredMedia: string | null;
}

export interface ApiTermRow {
  id: string; kind: string; name: string; slug: string;
  parent_id: string | null; sort: number; description: string | null;
}

export interface ApiBylineRow {
  id: string; name: string; role: string; bio: string; image_url: string; image_alt: string;
}

export interface ApiMediaRow {
  id: string; name: string; alt: string; credit: string;
  r2_key: string | null; url: string; created_at: string;
}

export interface ApiBuildRow { no: number; created_at: string; note: string; site_data_key: string; }

export interface ApiBootstrap {
  posts: ApiPost[];
  terms: ApiTermRow[];
  bylines: ApiBylineRow[];
  media: ApiMediaRow[];
  siteConfig: Record<string, unknown>;
  builds: ApiBuildRow[];
}

/* ================= 日付ユーティリティ =================
   コンソールは "2026-11-14T09:00:00" 形式、BFF の日付列は "2026-11-14" のことがある */

const toConsoleDate = (v: string | null | undefined): string | null => {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T09:00:00`;
  return v.replace(/Z$/, "");
};

/* ================= 記事 =================
   APIモードでは記事ID = slug (BFF の posts.id がそのまま公開URLのキー)。
   署名は BFF 側が著者名を ID として保持するため、コンソールでも id = 著者名で統一する */

export function apiPostToConsole(p: ApiPost): Post {
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    slug: p.id,
    eyebrow: p.eyebrow ?? "",
    excerpt: p.excerpt ?? "",
    body: p.bodyMd ?? blocksToMarkdown((p.bodyBlocks ?? []) as Block[]),
    featuredId: p.featuredMedia ? `m-${p.featuredMedia}` : null,
    featured: !!p.featured,
    category: p.category ?? "",
    tags: p.tags ?? [],
    collections: [],
    locale: p.locale === "en" ? "en" : "ja",
    translationOf: p.translationOf ?? null,
    bylines: p.bylines ?? [],
    status: p.status,
    publishedAt: toConsoleDate(p.publishedAt),
    scheduledAt: toConsoleDate(p.scheduledAt),
    updatedAt: toConsoleDate(p.updatedAt) ?? "",
    views: p.views ?? 0,
    noindex: !!p.noindex,
    canonical: p.canonical ?? "",
    sanitizedHtml: p.sanitizedHtml ?? undefined,
  };
}

export function consolePostToApi(post: Post, media: MediaItem[]): Record<string, unknown> {
  const mediaKeyBySrc = new Map<string, string>();
  for (const m of media) {
    mediaKeyBySrc.set(m.name, m.name);
    if (m.dataUrl) mediaKeyBySrc.set(m.dataUrl, m.name);
  }
  return {
    id: post.slug || post.id,
    kind: post.kind,
    title: post.title,
    eyebrow: post.eyebrow,
    excerpt: post.excerpt,
    bodyBlocks: markdownToBlocks(post.body, (src) => mediaKeyBySrc.get(src) ?? src),
    bodyMd: post.body,
    featured: post.featured,
    category: post.category || null,
    tags: post.tags,
    locale: post.locale,
    translationOf: post.translationOf,
    bylines: post.bylines,
    status: post.status,
    publishedAt: post.publishedAt,
    scheduledAt: post.scheduledAt,
    views: post.views,
    noindex: post.noindex,
    canonical: post.canonical,
    featuredMedia: post.featuredId ? post.featuredId.replace(/^m-/, "") : null,
  };
}

/* ================= 用語 / 署名 / メディア / ビルド ================= */

export const apiTermToConsole = (t: ApiTermRow): Term => ({
  id: t.id,
  kind: (t.kind === "tag" || t.kind === "collection" ? t.kind : "category") as Term["kind"],
  name: t.name,
  slug: t.slug,
  parentId: t.parent_id ?? null,
  order: t.sort ?? 0,
  desc: t.description ?? undefined,
});

export const consoleTermToApi = (t: Term): Record<string, unknown> => ({
  id: t.id, kind: t.kind, name: t.name, slug: t.slug,
  parentId: t.parentId, sort: t.order, description: t.desc ?? "",
});

const hueOf = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 8;

export const apiBylineToConsole = (b: ApiBylineRow): Byline => ({
  id: b.id, name: b.name, role: b.role, bio: b.bio, hue: hueOf(b.id), image: b.image_url || undefined,
});

export const consoleBylineToApi = (b: Byline): Record<string, unknown> => ({
  id: b.id, name: b.name, role: b.role, bio: b.bio, imageUrl: b.image ?? "", imageAlt: "",
});

export const apiMediaToConsole = (m: ApiMediaRow, i = 0): MediaItem => ({
  id: `m-${m.id}`,
  name: m.name,
  alt: m.alt ?? "",
  credit: m.credit ?? "",
  motif: i % 6,
  hue: i % 8,
  createdAt: toConsoleDate(m.created_at) ?? "",
  dataUrl: m.url || undefined,
});

export const consoleMediaToApi = (m: MediaItem): Record<string, unknown> => ({
  id: m.id.replace(/^m-/, ""), name: m.name, alt: m.alt, credit: m.credit, url: m.dataUrl ?? "",
});

export const apiBuildToConsole = (b: ApiBuildRow): BuildRecord => ({
  id: `build-${b.no}`, no: b.no, at: toConsoleDate(b.created_at) ?? b.created_at, note: b.note ?? "",
});

/* ================= サイト設定 =================
   blogTokens はコンソール側のプレビュー用トークンで BFF には持たせない。
   カテゴリ説明は用語 (terms.description) 側が正で、ここでは扱わない */

export function apiSiteConfigToConsole(raw: Record<string, unknown>, base: SiteConfig): SiteConfig {
  const str = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : undefined);
  return {
    ...base,
    name: str("name") ?? base.name,
    shortName: str("shortName") ?? base.shortName,
    tagline: str("tagline") ?? base.tagline,
    copyright: str("copyright") ?? base.copyright,
    nav: Array.isArray(raw.nav) ? (raw.nav as SiteConfig["nav"]) : base.nav,
    legal: Array.isArray(raw.legal) ? (raw.legal as SiteConfig["legal"]) : base.legal,
    contact: raw.contact && typeof raw.contact === "object" ? (raw.contact as SiteConfig["contact"]) : base.contact,
    featuredOrder: Array.isArray(raw.featuredOrder) ? (raw.featuredOrder as string[]) : base.featuredOrder,
    prSlots: raw.prSlots && typeof raw.prSlots === "object" ? (raw.prSlots as { article: string; home: string }) : base.prSlots,
  };
}

export function consoleSiteConfigToApi(c: SiteConfig): Record<string, unknown> {
  return {
    name: c.name,
    shortName: c.shortName,
    tagline: c.tagline,
    copyright: c.copyright,
    nav: c.nav,
    legal: c.legal,
    contact: c.contact,
    featuredOrder: c.featuredOrder,
    prSlots: c.prSlots ?? { article: "", home: "" },
  };
}
