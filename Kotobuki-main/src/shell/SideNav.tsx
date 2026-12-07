import {
  Activity, ArrowLeftRight, BookOpen, ChevronDown, FileText, Files, FolderTree, Gauge,
  Image, LayoutDashboard, LayoutTemplate, MessageSquare, Palette, Pin, ShieldCheck,
  Sparkles, Star, Upload, Wrench,
} from "lucide-react";
import type { ReactNode } from "react";
import { SCREEN_LABEL, useStore } from "../store";
import type { ScreenId } from "../store";
import { lintPosts } from "../util";

interface NavDef { id: ScreenId; icon: ReactNode; badge?: number; }

export function SideNav({ flyoutOpen, onCloseFlyout }: { flyoutOpen: boolean; onCloseFlyout: () => void }) {
  const s = useStore();
  const pendingComments = s.comments.filter((c) => c.status === "pending").length;
  const reviewCount = s.posts.filter((p) => p.status === "in_review").length;
  const lintCount = lintPosts(s.posts, s.media).length;
  const latestBuild = s.builds[0];

  const groups: { key: string; label: string; items: NavDef[] }[] = [
    {
      key: "content", label: "Content", items: [
        { id: "posts", icon: <FileText size={16} />, badge: reviewCount },
        { id: "pages", icon: <Files size={16} /> },
        { id: "media", icon: <Image size={16} /> },
        { id: "taxonomy", icon: <FolderTree size={16} /> },
      ],
    },
    {
      key: "site", label: "Site", items: [
        { id: "front", icon: <LayoutTemplate size={16} /> },
        { id: "menus", icon: <BookOpen size={16} /> },
        { id: "redirects", icon: <ArrowLeftRight size={16} /> },
      ],
    },
    {
      key: "engage", label: "Engage", items: [
        { id: "comments", icon: <MessageSquare size={16} />, badge: pendingComments },
      ],
    },
    {
      key: "settings", label: "Settings", items: [
        { id: "users", icon: <ShieldCheck size={16} /> },
        { id: "theme", icon: <Palette size={16} /> },
        { id: "import", icon: <Upload size={16} /> },
      ],
    },
    {
      key: "tools", label: "Tools", items: [
        { id: "logs", icon: <Activity size={16} /> },
        { id: "lint", icon: <Gauge size={16} />, badge: lintCount },
      ],
    },
  ];

  const isActive = (id: ScreenId) => s.route.screen === id || (id === "posts" && s.route.screen === "editor");

  const NavButton = ({ id, icon, badge }: NavDef) => (
    <div className={`nav-row ${isActive(id) ? "active" : ""}`}>
      <button className="nav-link" onClick={() => { s.navigate(id); onCloseFlyout(); }}>
        {icon}<span>{SCREEN_LABEL[id]}</span>
        {badge ? <b className="nav-badge" title={`未処理 ${badge}件`}>{badge}</b> : null}
      </button>
      <button className={`nav-star ${s.prefs.favorites.includes(id) ? "on" : ""}`}
        aria-label={`${SCREEN_LABEL[id]}をお気に入り${s.prefs.favorites.includes(id) ? "から外す" : "に追加"}`}
        onClick={() => s.setPrefs({ favorites: s.prefs.favorites.includes(id) ? s.prefs.favorites.filter((f) => f !== id) : [...s.prefs.favorites, id] })}>
        <Star size={13} fill={s.prefs.favorites.includes(id) ? "currentColor" : "none"} />
      </button>
    </div>
  );

  const body = (
    <nav className="sidenav-inner" aria-label="コンソールナビゲーション">
      <div className="nav-section pinned">
        <div className="nav-caption"><Star size={11} /> Favorites</div>
        {s.prefs.favorites.length === 0 && <p className="nav-hint">星マークでよく使う画面をピン留め</p>}
        {s.prefs.favorites.map((id) => {
          const def = groups.flatMap((g) => g.items).find((i) => i.id === id);
          return def ? <NavButton key={id} {...def} /> : null;
        })}
        <div className="nav-caption"><Activity size={11} /> Recents</div>
        {s.prefs.recents.length === 0 && <p className="nav-hint">最近開いた画面がここに表示されます</p>}
        {s.prefs.recents.slice(0, 5).map((r) => (
          <div key={r.screen} className={`nav-row subtle ${isActive(r.screen as ScreenId) ? "active" : ""}`}>
            <button className="nav-link" onClick={() => { s.navigate(r.screen as ScreenId); onCloseFlyout(); }}>
              <Pin size={13} /><span>{r.label}</span>
            </button>
          </div>
        ))}
      </div>
      <div className="nav-sep" />
      <div className="nav-row overview-row">
        <NavButton id="overview" icon={<LayoutDashboard size={16} />} />
      </div>
      {groups.map((g) => {
        const open = s.prefs.navGroups[g.key] ?? true;
        return (
          <div className="nav-section" key={g.key}>
            <button className="nav-group" aria-expanded={open}
              onClick={() => s.setPrefs({ navGroups: { ...s.prefs.navGroups, [g.key]: !open } })}>
              <ChevronDown size={13} className={open ? "" : "closed"} />{g.label}
            </button>
            {open && g.items.map((item) => <NavButton key={item.id} {...item} />)}
          </div>
        );
      })}
      <div className="nav-foot">
        <div className="build-chip">
          <Sparkles size={13} />
          <span>build <strong>#{latestBuild?.no ?? "—"}</strong></span>
          <em className={`env-${s.prefs.env}`}>{s.prefs.env}</em>
        </div>
        <button className="nav-link tools-preview" onClick={() => { s.setPrefs({ drawerOpen: true, drawerTab: "cli" }); onCloseFlyout(); }}>
          <Wrench size={15} /><span>一括CLIを開く</span>
        </button>
      </div>
    </nav>
  );

  if (s.prefs.navDocked) return <aside className="sidenav docked">{body}</aside>;
  return (
    <>
      {flyoutOpen && <div className="flyout-scrim" onClick={onCloseFlyout} />}
      <aside className={`sidenav flyout ${flyoutOpen ? "open" : ""}`}>{body}</aside>
    </>
  );
}