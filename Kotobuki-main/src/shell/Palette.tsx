import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, Clock, Eye, FileText, FolderTree, Image, Moon, Plus, Search,
  Settings, Sparkles, Star, UserRound, Zap,
} from "lucide-react";
import { SCREEN_LABEL, useStore } from "../store";
import type { ScreenId } from "../store";
import { Kbd } from "../ui";
import { STATUS_LABEL } from "../types";

interface Cmd { id: string; group: string; label: string; hint?: string; icon: React.ReactNode; run: () => void; }

const TYPE_PREFIX: Record<string, string> = {
  posts: "記事", pages: "ページ", media: "メディア", terms: "ターム", users: "ユーザー",
  settings: "設定", actions: "アクション",
};

export function CommandPalette() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const commands = useMemo<Cmd[]>(() => {
    const nav = (id: ScreenId, label?: string): Cmd => ({
      id: `nav-${id}`, group: "移動", label: label ?? SCREEN_LABEL[id], hint: `/console/${s.prefs.locale}/${id}`,
      icon: <ArrowRight size={14} />, run: () => s.navigate(id),
    });
    const actions: Cmd[] = [
      { id: "act-new", group: "アクション", label: "新しい記事を作成", icon: <Plus size={14} />, run: () => s.navigate("editor", undefined, "new") },
      { id: "act-reader", group: "アクション", label: "読者面プレビューを開く", icon: <Eye size={14} />, run: () => s.openReader({ mode: "front" }) },
      { id: "act-build", group: "アクション", label: "ビルドを発番して配信", icon: <Sparkles size={14} />, run: () => s.publishBuild("コマンドパレットからの手動配信") },
      { id: "act-dark", group: "アクション", label: "ダークモードを切替", icon: <Moon size={14} />, run: () => s.setPrefs({ theme: document.documentElement.dataset.theme === "dark" ? "light" : "dark" }) },
      { id: "act-drawer", group: "アクション", label: "ボトムドロア (CLI) を開く", icon: <Zap size={14} />, run: () => s.setPrefs({ drawerOpen: true, drawerTab: "cli" }) },
      { id: "act-density", group: "アクション", label: "テーブル密度を切替", icon: <Settings size={14} />, run: () => s.setPrefs({ density: s.prefs.density === "regular" ? "compact" : "regular" }) },
    ];
    const screens: Cmd[] = (["overview", "posts", "pages", "media", "taxonomy", "front", "menus", "redirects", "comments", "users", "theme", "import", "logs", "lint"] as ScreenId[]).map((id) => nav(id));
    const posts: Cmd[] = s.posts.map((p) => ({
      id: `post-${p.id}`, group: p.kind === "page" ? "ページ" : "記事",
      label: p.title, hint: `${STATUS_LABEL[p.status]} · /${p.slug}`,
      icon: <FileText size={14} />, run: () => s.navigate("editor", undefined, p.id),
    }));
    const media: Cmd[] = s.media.map((m) => ({
      id: `media-${m.id}`, group: "メディア", label: m.name, hint: m.alt || "alt未設定",
      icon: <Image size={14} />, run: () => s.navigate("media", { sel: m.id }),
    }));
    const terms: Cmd[] = s.terms.map((t) => ({
      id: `term-${t.id}`, group: "ターム", label: t.name, hint: `${t.kind} · /${t.slug}`,
      icon: <FolderTree size={14} />, run: () => s.navigate("taxonomy", { tab: t.kind === "category" ? "categories" : t.kind === "tag" ? "tags" : "collections" }),
    }));
    const users: Cmd[] = s.users.map((u) => ({
      id: `user-${u.id}`, group: "ユーザー", label: u.name, hint: `${u.role} · ${u.email}`,
      icon: <UserRound size={14} />, run: () => s.navigate("users"),
    }));
    return [...actions, ...screens, ...posts, ...media, ...terms, ...users];
  }, [s]);

  const { results, typeFocus } = useMemo(() => {
    let query = q.trim();
    let focus: string | null = null;
    const m = query.match(/^\/(\S*)\s*(.*)$/);
    if (m) {
      const key = Object.keys(TYPE_PREFIX).find((k) => k.startsWith(m[1].toLowerCase()) && m[1].length > 0);
      if (key) { focus = key; query = m[2]; }
    }
    const norm = query.toLocaleLowerCase("ja");
    let list = commands;
    if (focus) {
      const groupMap: Record<string, string[]> = {
        posts: ["記事"], pages: ["ページ"], media: ["メディア"], terms: ["ターム"],
        users: ["ユーザー"], settings: ["移動"], actions: ["アクション"],
      };
      list = list.filter((c) => groupMap[focus!].includes(c.group));
      if (focus === "settings") list = list.filter((c) => ["users", "theme", "import"].some((x) => c.id === `nav-${x}`));
    }
    if (norm) list = list.filter((c) => `${c.label} ${c.hint ?? ""}`.toLocaleLowerCase("ja").includes(norm));
    else if (!focus) {
      const history = s.prefs.paletteHistory.map((id) => commands.find((c) => c.id === id)).filter((c): c is Cmd => !!c);
      const favs = s.prefs.favorites.map((f) => commands.find((c) => c.id === `nav-${f}`)).filter((c): c is Cmd => !!c);
      const seen = new Set<string>();
      list = [...history, ...favs, ...commands.filter((c) => c.group === "アクション")].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
    }
    return { results: list.slice(0, 12), typeFocus: focus };
  }, [q, commands, s.prefs.paletteHistory, s.prefs.favorites]);

  useEffect(() => { setCursor(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const execute = (c: Cmd) => {
    s.setPrefs({ paletteHistory: [c.id, ...s.prefs.paletteHistory.filter((x) => x !== c.id)].slice(0, 6) });
    s.setPaletteOpen(false);
    c.run();
  };

  const groups = [...new Set(results.map((r) => r.group))];

  return (
    <div className="palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) s.setPaletteOpen(false); }}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="コマンドパレット">
        <div className="palette-input">
          <Search size={17} />
          <input ref={inputRef} value={q} placeholder="検索… (/posts /media /actions で種別フォーカス)"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
              if (e.key === "Enter" && results[cursor]) execute(results[cursor]);
              if (e.key === "Escape") s.setPaletteOpen(false);
            }} />
          {typeFocus && <span className="palette-focus">{TYPE_PREFIX[typeFocus]}</span>}
          <Kbd>Esc</Kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {results.length === 0 && <p className="palette-empty">「{q}」に一致する項目がありません</p>}
          {groups.map((g) => (
            <div key={g}>
              <div className="palette-group">
                {g === "移動" && !q ? <><Star size={11} /> お気に入り / 履歴</> : g}
              </div>
              {results.filter((r) => r.group === g).map((r) => {
                const idx = results.indexOf(r);
                return (
                  <button key={r.id} data-idx={idx} className={`palette-item ${idx === cursor ? "cursor" : ""}`}
                    onMouseEnter={() => setCursor(idx)} onClick={() => execute(r)}>
                    {r.icon}
                    <span className="palette-label">{r.label}</span>
                    {r.hint && <em>{r.hint}</em>}
                    {idx === cursor && <Kbd>↵</Kbd>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <footer className="palette-foot">
          <span><Clock size={12} /> 履歴とお気に入りを統合表示</span>
          <span><Kbd>↑↓</Kbd> 移動 <Kbd>↵</Kbd> 実行</span>
        </footer>
      </div>
    </div>
  );
}