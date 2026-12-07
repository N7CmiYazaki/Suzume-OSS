import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { generateSiteData, type SiteConfig } from "./blog";
import {
  CURRENT_USER, defaultSiteConfig, seedActivity, seedBuilds, seedBylines, seedComments,
  seedMedia, seedMenus, seedNotices, seedPosts, seedRedirects, seedSavedViews, seedTerms,
  seedUsers, seedWidgets,
} from "./data";
import type {
  ActivityItem, BuildRecord, Byline, CommentItem, Flash, JobItem, Locale,
  MediaItem, MenuItem, Notice, NoticeKind, Post, PostStatus, Prefs, RedirectItem, Revision,
  Role, SavedView, Term, TokenOverrides, UserItem, Widget,
} from "./types";
import { STATUS_LABEL } from "./types";
import { uid } from "./util";
import { apiConfigured, cms } from "./api/client";
import {
  apiBuildToConsole, apiBylineToConsole, apiMediaToConsole, apiPostToConsole, apiSiteConfigToConsole,
  apiTermToConsole, consoleMediaToApi, consolePostToApi, consoleSiteConfigToApi,
  consoleTermToApi, type ApiBootstrap,
} from "./api/cms-map";

/* ================= URLルーター (状態=URL §6.1/C10) ================= */
export type ScreenId =
  | "overview" | "posts" | "pages" | "editor" | "media" | "taxonomy" | "bylines"
  | "front" | "menus" | "redirects" | "comments" | "users" | "theme" | "import" | "logs" | "lint";

export interface Route { screen: ScreenId; postId: string | null; params: Record<string, string>; }

const SCREENS: ScreenId[] = ["overview", "posts", "pages", "editor", "media", "taxonomy", "bylines", "front", "menus", "redirects", "comments", "users", "theme", "import", "logs", "lint"];

export function parseHash(): Route {
  const h = window.location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  const seg = path.split("/").filter(Boolean);
  // #/console/{locale}/{screen}...
  let rest = seg;
  if (rest[0] === "console") rest = rest.slice(2);
  const params: Record<string, string> = {};
  new URLSearchParams(qs ?? "").forEach((v, k) => { params[k] = v; });
  if (rest[0] === "posts" && rest[2] === "edit") return { screen: "editor", postId: rest[1], params };
  const screen = SCREENS.includes(rest[0] as ScreenId) ? (rest[0] as ScreenId) : "overview";
  return { screen, postId: null, params };
}

function buildHash(locale: Locale, screen: ScreenId, postId?: string | null, params?: Record<string, string>): string {
  const qs = params ? Object.entries(params).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&") : "";
  const path = screen === "editor" && postId ? `posts/${postId}/edit` : screen;
  return `#/console/${locale}/${path}${qs ? `?${qs}` : ""}`;
}

/* ================= 永続化 ================= */
const PREFIX = "kotobuki.v4.";
function usePersisted<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* quota */ }
  }, [key, value]);
  return [value, setValue];
}

export const defaultPrefs: Prefs = {
  density: "regular", theme: "auto", navDocked: true,
  navGroups: { content: true, site: true, engage: true, settings: true, tools: false },
  favorites: ["posts", "media", "front"], recents: [],
  locale: "ja", site: "mirai-journal", env: "preview",
  drawerOpen: false, drawerTab: "preview", drawerH: 340, helpOpen: false,
  tokens: { accent: "#2f5aa8", radius: 8, display: "Inter Tight", body: "Inter" },
  paletteHistory: [], columns: ["status", "category", "byline", "updated", "views"],
};

export interface ReaderTarget { mode: "front" | "article" | "hub" | "search"; postId?: string; termId?: string; q?: string; }

/* 認証状態 (仕様書 §4 / §10)。本番は Workers BFF が Cookie でトークンを管理し、
   ブラウザにはユーザー情報とロールのみを渡す。デモモードはローカル認証。 */
export interface AuthState {
  mode: "demo" | "api";
  email: string;
  role: Role;
  accessToken?: string;
  refreshToken?: string;
}
export const defaultAuth: AuthState = { mode: "demo", email: "editors@mirai-journal.jp", role: "super_admin" };

/* ================= Store ================= */
export interface Store {
  route: Route;
  navigate: (screen: ScreenId, params?: Record<string, string>, postId?: string) => void;
  setParams: (partial: Record<string, string>) => void;
  posts: Post[]; media: MediaItem[]; terms: Term[]; bylines: Byline[]; comments: CommentItem[];
  users: UserItem[]; siteConfig: SiteConfig; menus: MenuItem[]; redirects: RedirectItem[];
  savedViews: SavedView[]; widgets: Widget[]; builds: BuildRecord[]; activity: ActivityItem[];
  notices: Notice[]; revisions: Revision[]; jobs: JobItem[]; prefs: Prefs;
  flashes: Flash[]; paletteOpen: boolean; reader: ReaderTarget | null;
  drawerPostId: string | null; dataVersion: number;
  auth: AuthState | null; setAuth: Dispatch<SetStateAction<AuthState | null>>;
  canEdit: boolean; canAdmin: boolean;
  setPosts: Dispatch<SetStateAction<Post[]>>; setMedia: Dispatch<SetStateAction<MediaItem[]>>;
  setTerms: Dispatch<SetStateAction<Term[]>>; setBylines: Dispatch<SetStateAction<Byline[]>>;
  setComments: Dispatch<SetStateAction<CommentItem[]>>; setUsers: Dispatch<SetStateAction<UserItem[]>>;
  setSiteConfig: Dispatch<SetStateAction<SiteConfig>>; setMenus: Dispatch<SetStateAction<MenuItem[]>>;
  setRedirects: Dispatch<SetStateAction<RedirectItem[]>>; setSavedViews: Dispatch<SetStateAction<SavedView[]>>;
  setWidgets: Dispatch<SetStateAction<Widget[]>>; setNotices: Dispatch<SetStateAction<Notice[]>>;
  setPrefs: (partial: Partial<Prefs>) => void; setTokens: (partial: Partial<TokenOverrides>) => void;
  setPaletteOpen: Dispatch<SetStateAction<boolean>>;
  openReader: (t: ReaderTarget) => void; closeReader: () => void;
  setDrawerPostId: Dispatch<SetStateAction<string | null>>;
  flash: (kind: NoticeKind, text: string, undo?: () => void) => void;
  dismissFlash: (id: string) => void;
  notify: (kind: NoticeKind, title: string, body?: string) => void;
  log: (action: string, targetType: string, targetId: string, detail: string) => void;
  upsertPost: (post: Post, note?: string) => void;
  toggleFeatured: (post: Post) => void;
  deletePost: (id: string) => void;
  changeStatus: (ids: string[], status: PostStatus) => void;
  saveRevision: (postId: string, title: string, body: string, label: string, auto: boolean) => void;
  publishBuild: (note: string) => void;
  rollbackBuild: (no: number) => void;
  termName: (id: string) => string;
  bylineNames: (ids: string[]) => string;
  resetAll: () => void;
}

const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [posts, setPosts] = usePersisted<Post[]>("posts", seedPosts);
  const [media, setMedia] = usePersisted<MediaItem[]>("media", seedMedia);
  const [terms, setTerms] = usePersisted<Term[]>("terms", seedTerms);
  const [bylines, setBylines] = usePersisted<Byline[]>("bylines", seedBylines);
  const [comments, setComments] = usePersisted<CommentItem[]>("comments", seedComments);
  const [users, setUsers] = usePersisted<UserItem[]>("users", seedUsers);
  const [siteConfig, setSiteConfig] = usePersisted<SiteConfig>("siteConfig", defaultSiteConfig);
  const [menus, setMenus] = usePersisted<MenuItem[]>("menus", seedMenus);
  const [redirects, setRedirects] = usePersisted<RedirectItem[]>("redirects", seedRedirects);
  const [savedViews, setSavedViews] = usePersisted<SavedView[]>("savedViews", seedSavedViews);
  const [widgets, setWidgets] = usePersisted<Widget[]>("widgets", seedWidgets);
  const [builds, setBuilds] = usePersisted<BuildRecord[]>("builds", seedBuilds);
  const [activity, setActivity] = usePersisted<ActivityItem[]>("activity", seedActivity);
  const [notices, setNotices] = usePersisted<Notice[]>("notices", seedNotices);
  const [revisions, setRevisions] = usePersisted<Revision[]>("revisions", []);
  const [prefs, setPrefsState] = usePersisted<Prefs>("prefs", defaultPrefs);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [flashes, setFlashes] = useState<Flash[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [reader, setReader] = useState<ReaderTarget | null>(null);
  const [drawerPostId, setDrawerPostId] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => parseHash());
  const [dataVersion, setDataVersion] = useState(0);
  const [auth, setAuth] = usePersisted<AuthState | null>("auth", null);
  const timers = useRef<number[]>([]);

  /* APIモード (BFF連携) の状態管理 */
  const apiMode = !!auth && auth.mode === "api" && apiConfigured();
  const hydratedRef = useRef(false);
  const syncSnap = useRef<{ terms: Term[]; media: MediaItem[]; siteConfig: SiteConfig } | null>(null);

  /* CMSデータ → 実サイトプレビュー用ブリッジ (同一オリジンiframeが同期取得) */
  useEffect(() => {
    const t = window.setTimeout(() => {
      const include = [drawerPostId, reader?.postId].filter((x): x is string => !!x);
      window.__KOTOBUKI_SITE_DATA__ = generateSiteData({
        posts, media, terms, bylines, menus, siteConfig, includeDraftIds: include,
      });
      setDataVersion((v) => v + 1);
    }, 350);
    return () => window.clearTimeout(t);
  }, [posts, media, terms, bylines, menus, siteConfig, drawerPostId, reader]);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [prefs.locale]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  /* テーマ・密度・トークン適用 (読者面と同一ソース P4/P5) */
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = prefs.theme === "dark" || (prefs.theme === "auto" && mq.matches);
      root.dataset.theme = dark ? "dark" : "light";
      root.dataset.density = prefs.density;
      const t = prefs.tokens;
      const accent = dark && t.accent.toLowerCase() === "#2f5aa8" ? "#6f97d8" : t.accent;
      root.style.setProperty("--pc-accent", accent);
      root.style.setProperty("--pc-accent-text", accent);
      root.style.setProperty("--pc-accent-hover", `color-mix(in srgb, ${accent} 80%, ${dark ? "white" : "black"})`);
      root.style.setProperty("--pc-accent-soft", `color-mix(in srgb, ${accent} ${dark ? 22 : 11}%, var(--pc-surface-1))`);
      root.style.setProperty("--pc-info", accent);
      root.style.setProperty("--pc-r-sm", `${t.radius}px`);
      root.style.setProperty("--pc-r-md", `${t.radius * 2}px`);
      root.style.setProperty("--pc-display", `"${t.display}", "Noto Sans JP", sans-serif`);
      root.style.setProperty("--pc-body", `"${t.body}", "Noto Sans JP", sans-serif`);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [prefs.theme, prefs.density, prefs.tokens]);

  const setPrefs = (partial: Partial<Prefs>) => setPrefsState((p) => ({ ...p, ...partial }));
  const setTokens = (partial: Partial<TokenOverrides>) => setPrefsState((p) => ({ ...p, tokens: { ...p.tokens, ...partial } }));

  const navigate = (screen: ScreenId, params?: Record<string, string>, postId?: string) => {
    const hash = buildHash(prefs.locale, screen, postId, params);
    if (window.location.hash !== hash) window.location.hash = hash;
    else setRoute(parseHash());
    if (screen !== "editor") {
      const label = SCREEN_LABEL[screen] ?? screen;
      setPrefsState((p) => ({
        ...p,
        recents: [{ screen, label, at: new Date().toISOString() }, ...p.recents.filter((r) => r.screen !== screen)].slice(0, 10),
      }));
    }
  };

  const setParams = (partial: Record<string, string>) => {
    const next = { ...route.params, ...partial };
    for (const k of Object.keys(next)) if (next[k] === "") delete next[k];
    const hash = buildHash(prefs.locale, route.screen, route.postId, next);
    window.history.replaceState(null, "", hash);
    setRoute({ ...route, params: next });
  };

  /* Flashbar (sticky stack §6.1) */
  const dismissFlash = (id: string) => setFlashes((f) => f.filter((x) => x.id !== id));
  const flash = (kind: NoticeKind, text: string, undo?: () => void) => {
    const id = uid("fl");
    setFlashes((f) => [...f.filter((x) => x.text !== text), { id, kind, text, undo }].slice(-4));
    const t = window.setTimeout(() => dismissFlash(id), undo ? 9000 : 5000);
    timers.current.push(t);
  };

  const notify = (kind: NoticeKind, title: string, body?: string) =>
    setNotices((n) => [{ id: uid("n"), kind, title, body, at: new Date().toISOString(), read: false }, ...n].slice(0, 40));

  const log = (action: string, targetType: string, targetId: string, detail: string) =>
    setActivity((a) => [{ id: uid("ac"), at: new Date().toISOString(), who: CURRENT_USER, action, targetType, targetId, detail }, ...a].slice(0, 200));

  /* ================= APIモード (BFF連携) =================
     ログイン後に /cms/bootstrap でサーバーの状態へ置き換える。用語・
     メディア・サイト設定はスナップショットとの差分をデバウンスして同期する。
     著者プロフィールはアカウント (ユーザー) 管理に統合されたため、ここでは同期しない
     (bootstrap の bylines はアカウントから生成されたミラーの読み取り専用) */
  const applyBootstrap = (d: ApiBootstrap) => {
    const cTerms = d.terms.map(apiTermToConsole);
    const cBylines = d.bylines.map(apiBylineToConsole);
    const cMedia = d.media.map((m, i) => apiMediaToConsole(m, i));
    const cConfig = apiSiteConfigToConsole(d.siteConfig, defaultSiteConfig);
    setPosts(d.posts.map(apiPostToConsole));
    setTerms(cTerms); setBylines(cBylines); setMedia(cMedia);
    setSiteConfig(cConfig); setBuilds(d.builds.map(apiBuildToConsole));
    syncSnap.current = { terms: cTerms, media: cMedia, siteConfig: cConfig };
  };

  useEffect(() => {
    if (!apiMode) { hydratedRef.current = false; syncSnap.current = null; return; }
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    void cms.bootstrap().then((res) => {
      if (!res.ok) {
        if (res.error.code === "AUTH_REQUIRED") {
          setAuth(null);
          flash("error", "セッションの有効期限が切れました。再度ログインしてください");
        } else {
          flash("error", `サーバー接続に失敗しました: ${res.error.message}`);
        }
        return;
      }
      applyBootstrap(res.data);
      flash("success", "サーバー (BFF) に接続し、最新データを取得しました");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiMode]);

  /* 用語・メディア・サイト設定の差分同期 (800ms デバウンス) */
  useEffect(() => {
    if (!apiMode || !syncSnap.current) return;
    const snap = syncSnap.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        const syncList = async <T extends { id: string }>(
          prev: T[], next: T[],
          create: (x: T) => Promise<{ ok: boolean }>,
          update: (id: string, x: T) => Promise<{ ok: boolean }>,
          remove: (id: string) => Promise<{ ok: boolean }>,
        ): Promise<boolean> => {
          let okAll = true;
          const prevById = new Map(prev.map((x) => [x.id, x]));
          const nextIds = new Set(next.map((x) => x.id));
          for (const item of next) {
            const before = prevById.get(item.id);
            if (!before) { if (!(await create(item)).ok) okAll = false; }
            else if (JSON.stringify(before) !== JSON.stringify(item)) { if (!(await update(item.id, item)).ok) okAll = false; }
          }
          for (const item of prev) if (!nextIds.has(item.id)) { if (!(await remove(item.id)).ok) okAll = false; }
          return okAll;
        };
        const results: boolean[] = [];
        results.push(await syncList(snap.terms, terms,
          (x) => cms.createTerm(consoleTermToApi(x)), (id, x) => cms.updateTerm(id, consoleTermToApi(x)), (id) => cms.deleteTerm(id)));
        results.push(await syncList(snap.media, media,
          (x) => cms.createMedia(consoleMediaToApi(x)), (id, x) => cms.updateMedia(id, consoleMediaToApi(x)), (id) => cms.deleteMedia(id)));
        if (JSON.stringify(consoleSiteConfigToApi(snap.siteConfig)) !== JSON.stringify(consoleSiteConfigToApi(siteConfig))) {
          results.push((await cms.updateSiteConfig(consoleSiteConfigToApi(siteConfig))).ok);
        }
        if (results.every(Boolean)) {
          syncSnap.current = { terms, media, siteConfig };
        } else {
          flash("error", "サーバーへの同期に失敗した項目があります (次の変更時に再試行します)");
        }
      })();
    }, 800);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terms, media, siteConfig, apiMode]);

  /* 公開ジョブ (GCP式ボトムドロアのジョブログへ) */
  const runJob = (kind: string, target: string, lines: string[], onDone?: () => void) => {
    const id = uid("job");
    setJobs((j) => [{ id, at: new Date().toISOString(), kind, target, status: "queued", log: ["キューに投入しました"] } as JobItem, ...j].slice(0, 30));
    const step = (i: number) => {
      const t = window.setTimeout(() => {
        setJobs((j) => j.map((job) => job.id === id
          ? { ...job, status: (i >= lines.length ? "done" : "running") as JobItem["status"], log: [...job.log, ...(i < lines.length ? [lines[i]] : ["完了しました"])] }
          : job));
        if (i >= lines.length) onDone?.();
        else step(i + 1);
      }, 550);
      timers.current.push(t);
    };
    step(0);
  };

  const upsertPost = (post: Post, note?: string) => {
    const prev = posts.find((p) => p.id === post.id);
    setPosts((ps) => {
      const exists = ps.some((p) => p.id === post.id);
      return exists ? ps.map((p) => (p.id === post.id ? post : p)) : [post, ...ps];
    });
    if (note) log(note, post.kind, post.id, post.title);
    if (apiMode) {
      const payload = consolePostToApi(post, media);
      const apiId = String(payload.id ?? post.id);
      void (async () => {
        const res = prev ? await cms.updatePost(apiId, payload) : await cms.createPost(payload);
        if (!res.ok) { flash("error", `サーバー保存に失敗しました: ${res.error.message}`); return; }
        if (prev && prev.status !== post.status) {
          const st = await cms.setPostStatus(apiId, post.status);
          if (!st.ok) flash("error", `ステータス変更に失敗しました: ${st.error.message}`);
        }
      })();
    }
  };

  /* 特集フラグの付け外し (Front 画面用)。API モードでは featured だけの
     部分更新を BFF へ送る (BFF の PUT は未指定フィールドを既存値で保持する
     ため、本文などを巻き戻す心配がない)。失敗時は表示を巻き戻す。 */
  const toggleFeatured = (post: Post) => {
    const next = !post.featured;
    const prevPosts = posts;
    const prevConfig = siteConfig;
    setPosts((ps) => ps.map((x) => (x.id === post.id ? { ...x, featured: next } : x)));
    setSiteConfig((c) => ({
      ...c,
      featuredOrder: next
        ? [...c.featuredOrder.filter((id) => id !== post.id), post.id]
        : c.featuredOrder.filter((id) => id !== post.id),
    }));
    log(next ? "特集に追加" : "特集から外す", "post", post.id, post.title);
    if (apiMode) {
      void cms.updatePost(post.slug || post.id, { featured: next }).then((res) => {
        if (!res.ok) {
          setPosts(prevPosts);
          setSiteConfig(prevConfig);
          flash("error", `特集の保存に失敗しました: ${res.error.message}`);
          return;
        }
        flash("success", next ? `「${post.title}」を特集に追加しました` : `「${post.title}」を特集から外しました`);
      });
    } else {
      flash("success", next ? `「${post.title}」を特集に追加しました` : `「${post.title}」を特集から外しました`);
    }
  };

  const deletePost = (id: string) => {
    const target = posts.find((p) => p.id === id);
    if (apiMode) {
      /* BFF の DELETE はアーカイブ (論理削除)。一覧でもアーカイブとして残す */
      setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, status: "archived" as PostStatus } : p)));
      log("アーカイブ", "post", id, target?.title ?? id);
      void cms.deletePost(target?.slug || id).then((res) => {
        if (!res.ok) flash("error", `サーバーでのアーカイブに失敗しました: ${res.error.message}`);
        else flash("info", `「${target?.title ?? id}」をアーカイブしました`);
      });
      return;
    }
    const prev = posts;
    setPosts((ps) => ps.filter((p) => p.id !== id));
    log("削除", "post", id, target?.title ?? id);
    flash("info", `「${target?.title ?? id}」を削除しました`, () => setPosts(prev));
  };

  const changeStatus = (ids: string[], status: PostStatus) => {
    if (apiMode) {
      const nowIso = new Date().toISOString();
      setPosts((ps) => ps.map((p) => ids.includes(p.id)
        ? { ...p, status, updatedAt: nowIso, publishedAt: status === "live" ? (p.publishedAt ?? nowIso) : p.publishedAt, scheduledAt: status === "scheduled" ? p.scheduledAt : null }
        : p));
      const titles = posts.filter((p) => ids.includes(p.id)).map((p) => p.title);
      log(`ステータス→${STATUS_LABEL[status]}`, "post", ids.join(","), titles.join(" / "));
      void (async () => {
        for (const id of ids) {
          const target = posts.find((x) => x.id === id);
          const res = await cms.setPostStatus(target?.slug || id, status);
          if (!res.ok) flash("error", `ステータス変更に失敗しました: ${res.error.message}`);
        }
      })();
      flash("success", `${ids.length}件を「${STATUS_LABEL[status]}」に移動しました`);
      return;
    }
    const prev = posts;
    const now = new Date().toISOString();
    setPosts((ps) => ps.map((p) => ids.includes(p.id)
      ? { ...p, status, updatedAt: now, publishedAt: status === "live" ? (p.publishedAt ?? now) : p.publishedAt, scheduledAt: status === "scheduled" ? p.scheduledAt : null }
      : p));
    const titles = posts.filter((p) => ids.includes(p.id)).map((p) => p.title);
    log(`ステータス→${STATUS_LABEL[status]}`, "post", ids.join(","), titles.join(" / "));
    if (status === "live") {
      ids.forEach((id) => {
        const p = posts.find((x) => x.id === id);
        runJob("publish", p?.title ?? id, ["site-data.js を再生成しています", "記事HTMLのキャッシュを再検証しています", "sitemap / OG メタを更新しています", "エッジへ配信しました"], () =>
          notify("success", "公開ジョブ完了", `「${p?.title ?? id}」を配信しました`));
      });
      flash("success", `${ids.length}件を公開しました。配信ジョブを実行中です`);
    } else if (status === "archived") {
      flash("info", `${ids.length}件をアーカイブしました`, () => setPosts(prev));
    } else {
      flash("success", `${ids.length}件を「${STATUS_LABEL[status]}」に移動しました`);
    }
  };

  const saveRevision = (postId: string, title: string, body: string, label: string, auto: boolean) => {
    setRevisions((rs) => {
      const last = rs.find((r) => r.postId === postId);
      if (last && last.title === title && last.body === body) return rs;
      const mine = rs.filter((r) => r.postId === postId);
      if (auto && mine[0]?.auto && Date.now() - new Date(mine[0].at).getTime() < 60000) {
        return rs.map((r) => (r.id === mine[0].id ? { ...r, title, body, at: new Date().toISOString() } : r));
      }
      return [{ id: uid("rev"), postId, at: new Date().toISOString(), who: CURRENT_USER, label, title, body, auto }, ...rs].slice(0, 300);
    });
  };

  const publishBuild = (note: string) => {
    if (apiMode) {
      void cms.publish(note).then((res) => {
        if (!res.ok) { flash("error", `公開に失敗しました: ${res.error.message}`); return; }
        setBuilds((b) => [{ id: `build-${res.data.buildNo}`, no: res.data.buildNo, at: new Date().toISOString(), note }, ...b]);
        log("ビルド公開", "build", `build-${res.data.buildNo}`, `#${res.data.buildNo} ${note}`);
        flash("success", `ビルド #${res.data.buildNo} を公開しました (${res.data.articleCount}記事)`);
      });
      return;
    }
    const no = Number(`2026${String(new Date().getMonth() + 1).padStart(2, "0")}${String(new Date().getDate()).padStart(2, "0")}${String(builds.length + 1).padStart(2, "0")}`);
    const rec: BuildRecord = { id: uid("bd"), no, at: new Date().toISOString(), note };
    setBuilds((b) => [rec, ...b]);
    log("ビルド公開", "build", rec.id, `#${no} ${note}`);
    runJob("build", `#${no}`, ["site-data.js を書き出しています", "読者面トークンをコンパイルしています", "プレビューバンドルを生成しています", "エッジキャッシュをパージしています"], () =>
      notify("success", `ビルド #${no} 配信完了`, note));
    flash("success", `ビルド #${no} を発行しました`);
  };

  const rollbackBuild = (no: number) => {
    if (apiMode) {
      void (async () => {
        const res = await cms.rollback(no);
        if (!res.ok) { flash("error", `ロールバックに失敗しました: ${res.error.message}`); return; }
        flash("success", `ビルド #${no} へロールバックしました (新ビルド #${res.data.buildNo})`);
        const boot = await cms.bootstrap();
        if (boot.ok) applyBootstrap(boot.data);
      })();
      return;
    }
    publishBuild(`#${no} へロールバック`);
  };

  const value = useMemo<Store>(() => ({
    route, navigate, setParams,
    posts, media, terms, bylines, comments, users, siteConfig, menus, redirects,
    savedViews, widgets, builds, activity, notices, revisions, jobs, prefs,
    flashes, paletteOpen, reader, drawerPostId, dataVersion,
    auth, setAuth,
    canEdit: !!auth && auth.role !== "viewer",
    canAdmin: !!auth && (auth.role === "super_admin" || auth.role === "admin"),
    setPosts, setMedia, setTerms, setBylines, setComments, setUsers, setSiteConfig, setMenus,
    setRedirects, setSavedViews, setWidgets, setNotices, setPrefs, setTokens, setPaletteOpen,
    openReader: (t) => setReader(t), closeReader: () => setReader(null), setDrawerPostId,
    flash, dismissFlash, notify, log, upsertPost, toggleFeatured, deletePost, changeStatus, saveRevision, publishBuild, rollbackBuild,
    termName: (id) => terms.find((t) => t.id === id)?.name ?? "未分類",
    bylineNames: (ids) => ids.map((id) => bylines.find((b) => b.id === id)?.name ?? "?").join("・"),
    resetAll: () => {
      Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
      window.location.hash = "#/console/ja/overview";
      window.location.reload();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [route, posts, media, terms, bylines, comments, users, siteConfig, menus, redirects, savedViews, widgets, builds, activity, notices, revisions, jobs, prefs, flashes, paletteOpen, reader, drawerPostId, dataVersion, auth]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const SCREEN_LABEL: Record<ScreenId, string> = {
  overview: "Overview", posts: "記事", pages: "ページ", editor: "エディタ", media: "メディア",
  taxonomy: "タクソノミー", bylines: "バイライン", front: "FrontComposer", menus: "メニュー",
  redirects: "リダイレクト", comments: "コメント", users: "ユーザーとロール", theme: "テーマ / トークン",
  import: "インポート / エクスポート", logs: "アクティビティ", lint: "SEO / a11y Lint",
};