/* 仕様書§4 コンテンツモデル */
export type Locale = "ja" | "en";
export type PostStatus = "draft" | "in_review" | "approved" | "scheduled" | "live" | "archived";
export type Role = "super_admin" | "admin" | "editor" | "viewer";

export interface Post {
  id: string;
  kind: "post" | "page";
  title: string;
  slug: string;
  eyebrow: string;
  excerpt: string;
  body: string; // Markdown (Portable Text相当のブロック源)
  featuredId: string | null;
  featured: boolean;
  category: string; // Term id
  tags: string[];
  collections: string[];
  locale: Locale;
  translationOf: string | null;
  bylines: string[]; // Byline ids (順序付き)
  status: PostStatus;
  publishedAt: string | null;
  scheduledAt: string | null;
  updatedAt: string;
  views: number;
  noindex: boolean;
  canonical: string;
  sanitizedHtml?: string;
}

export interface MediaItem {
  id: string;
  name: string;
  alt: string;
  credit: string;
  motif: number;
  hue: number;
  createdAt: string;
  dataUrl?: string; // アップロード実画像
}

export interface Term {
  id: string;
  kind: "category" | "tag" | "collection";
  name: string;
  slug: string;
  parentId: string | null;
  order: number;
  desc?: string;
}

export interface Byline {
  id: string;
  name: string;
  role: string;
  bio: string;
  hue: number;
  image?: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  author: string;
  text: string;
  status: "pending" | "approved" | "spam";
  createdAt: string;
}

export interface UserItem {
  id: string;
  name: string;
  email: string;
  role: Role;
  passwordHash?: string;
  locales: Locale[];
  categories: string[]; // 空 = 全カテゴリ
  status: "active" | "invited" | "disabled";
  hue: number;
  /* 著者プロフィール (アカウント形式化: バイラインは廃止しアカウントに統合) */
  displayName?: string;
  authorTitle?: string;
  bio?: string;
  image?: string;
  imageAlt?: string;
  hasPassword?: boolean;
}

export interface MenuItem {
  id: string;
  label: string;
  slug: string;
  parentId: string | null;
  order: number;
}

export interface RedirectItem { id: string; from: string; to: string; code: 301 | 302; }

export interface ActivityItem {
  id: string;
  at: string;
  who: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
}

export interface Revision {
  id: string;
  postId: string;
  at: string;
  who: string;
  label: string;
  title: string;
  body: string;
  auto: boolean;
}

export type NoticeKind = "success" | "error" | "warning" | "info";
export interface Notice {
  id: string;
  kind: NoticeKind;
  title: string;
  body?: string;
  at: string;
  read: boolean;
}

export interface Flash {
  id: string;
  kind: NoticeKind;
  text: string;
  undo?: () => void;
}

export interface PostQuery {
  status: string;
  cat: string;
  q: string;
  sort: string;
  tag: string;
  limit: number;
}

export interface SavedView { id: string; name: string; query: PostQuery; favorite: boolean; }

export type WidgetKey =
  | "drafts" | "review" | "schedule" | "popular"
  | "comments" | "translation" | "build" | "lint";
export interface Widget { id: string; key: WidgetKey; size: "regular" | "extended"; }

export interface BuildRecord { id: string; no: number; at: string; note: string; }

export interface JobItem {
  id: string;
  at: string;
  kind: string;
  target: string;
  status: "queued" | "running" | "done" | "error";
  log: string[];
}

export interface TokenOverrides {
  accent: string;
  radius: number;
  display: string;
  body: string;
}

export interface Prefs {
  density: "regular" | "compact";
  theme: "light" | "dark" | "auto";
  navDocked: boolean;
  navGroups: Record<string, boolean>;
  favorites: string[];
  recents: { screen: string; label: string; at: string }[];
  locale: Locale;
  site: string;
  env: "preview" | "publish";
  drawerOpen: boolean;
  drawerTab: "preview" | "jobs" | "cli";
  drawerH: number;
  helpOpen: boolean;
  tokens: TokenOverrides;
  paletteHistory: string[];
  /** 表示中の列 (配列順 = 表示順)。Collection preferences で並べ替え・表示切替 */
  columns: string[];
  wrapLines?: boolean;
  stripedRows?: boolean;
  pageSize?: number;
  mediaSize?: "s" | "m" | "l";
  mediaRatio?: "1x1" | "16x9";
}

export const STATUS_LABEL: Record<PostStatus, string> = {
  draft: "下書き",
  in_review: "レビュー中",
  approved: "承認済み",
  scheduled: "予約",
  live: "公開中",
  archived: "アーカイブ",
};

export const STATUS_FLOW: PostStatus[] = ["draft", "in_review", "approved", "scheduled", "live"];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "スーパー管理者",
  admin: "管理者",
  editor: "編集者",
  viewer: "閲覧者",
};