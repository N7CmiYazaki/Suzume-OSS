import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { FluentIcon, FluentNavIcon } from "./components/FluentIcon";
import { ConsoleSearch } from "./components/ConsoleSearch";
import { api } from "./api/client";
import { Avatar, Flashbar, Modal, notificationIcons } from "./components/ui";
import { LoginScreen } from "./screens/Login";
import { Overview } from "./screens/Overview";
import { RolesScreen } from "./screens/Roles";
import { UsersScreen } from "./screens/Users";
import { StoreProvider, useStore } from "./store";
import { ROLE_LABEL, type AuthState } from "./types";

export interface ConsoleScreen {
  id: string;
  label: string;
  icon: ReactNode;
  selectedIcon?: ReactNode;
  Component: ComponentType;
  isVisible?: (auth: AuthState) => boolean;
}

const coreScreens: readonly ConsoleScreen[] = [
  { id: "overview", label: "概要", icon: <FluentNavIcon name="layoutDashboard" />, Component: Overview },
  {
    id: "users",
    label: "ユーザー",
    icon: <FluentNavIcon name="users" />,
    Component: UsersScreen,
    isVisible: (auth) => auth.role === "administrator",
  },
  { id: "roles", label: "ロールと権限", icon: <FluentNavIcon name="shieldCheck" />, Component: RolesScreen },
];

function Shell({ screens }: { screens: readonly ConsoleScreen[] }) {
  const store = useStore();
  const [mobileNav, setMobileNav] = useState(false);
  const [headerPanel, setHeaderPanel] = useState<"search" | "notifications" | "account" | null>(null);
  const [compact, setCompact] = useState(() => window.matchMedia("(width < 768px)").matches);
  useEffect(() => {
    const breakpoint = window.matchMedia("(width < 768px)");
    const resize = () => {
      setCompact(breakpoint.matches);
      setMobileNav(false);
    };
    breakpoint.addEventListener("change", resize);
    return () => breakpoint.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    if (mobileNav) document.getElementById("nav-dismiss")?.focus();
  }, [mobileNav]);
  useEffect(() => {
    document.getElementById("main-content")?.scrollTo({ top: 0 });
  }, [store.route]);
  const auth = store.auth;
  if (!auth) return <LoginScreen />;

  const visibleScreens = screens.filter((screen) => screen.isVisible?.(auth) ?? true);
  const activeScreen = visibleScreens.find((screen) => screen.id === store.route) ?? coreScreens[0];
  const ActiveScreen = activeScreen.Component;
  const managementScreens = visibleScreens.filter((screen) => coreScreens.includes(screen));
  const extensionScreens = visibleScreens.filter((screen) => !coreScreens.includes(screen));

  const navigate = (id: string) => {
    store.navigate(id);
    if (mobileNav) requestAnimationFrame(() => document.getElementById("main-content")?.focus());
    setMobileNav(false);
  };

  const renderLinks = (items: readonly ConsoleScreen[]) => items.map((screen) => (
    <button key={screen.id} className={`nav-link ${activeScreen.id === screen.id ? "active" : ""}`}
      aria-current={activeScreen.id === screen.id ? "page" : undefined}
      aria-label={screen.label} title={screen.label} onClick={() => navigate(screen.id)}>
      {activeScreen.id === screen.id ? screen.selectedIcon ?? screen.icon : screen.icon}<span>{screen.label}</span>
    </button>
  ));

  const closeMenu = () => {
    setMobileNav(false);
    // The toggle can receive focus after the background stops being inert.
    requestAnimationFrame(() => document.getElementById("nav-toggle")?.focus());
  };

  const logout = () => {
    if (store.auth?.mode === "api" && store.auth.refreshToken) {
      void api.logout(store.auth.refreshToken);
    }
    setHeaderPanel(null);
    store.setAuth(null);
  };

  const inert = mobileNav ? { inert: "" } : {};
  const closePanel = () => setHeaderPanel(null);

  return (
    <div className={`console ${store.navDocked ? "nav-docked" : "nav-compact"} ${mobileNav ? "nav-open" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobileNav) closeMenu();
      }}>
      <header className="topbar" {...inert}>
        <button className="icon-btn nav-toggle" id="nav-toggle" aria-label="ナビゲーションを切り替え"
          aria-expanded={compact ? mobileNav : store.navDocked} aria-controls="console-navigation"
          onClick={() => compact ? setMobileNav(true) : store.setNavDocked(!store.navDocked)}>
          <FluentIcon name={(compact ? mobileNav : store.navDocked) ? "panelLeftClose" : "panelLeft"} />
        </button>
        <button className="brand" onClick={() => navigate("overview")}>
          <span className="brand-mark" aria-hidden="true">雀</span><strong>Suzume</strong>
        </button>
        <button className="global-search" aria-label="横断検索" aria-haspopup="dialog" onClick={() => setHeaderPanel("search")}>
          <FluentIcon name="search" /><span>ユーザー、設定、操作履歴を検索</span>
        </button>
        <div className="topbar-tools">
          <button className="icon-btn" aria-label="テーマを切り替え" title="テーマを切り替え"
            onClick={() => store.setTheme(store.theme === "light" ? "dark" : "light")}>
            <FluentIcon name={store.theme === "light" ? "moon" : "sun"} />
          </button>
          <button className="icon-btn" aria-label="通知" aria-haspopup="dialog" title="通知" onClick={() => setHeaderPanel("notifications")}>
            <FluentIcon name="alert" />
          </button>
          <button className="icon-btn" aria-label="アカウント" aria-haspopup="dialog" title={auth.email} onClick={() => setHeaderPanel("account")}>
            <Avatar email={auth.email} size={28} />
          </button>
        </div>
      </header>
      {mobileNav && <div className="nav-scrim" aria-hidden="true" onClick={closeMenu} />}
      <aside className="sidenav" id="console-navigation">
        <div className="nav-header">
          <span>ナビゲーション</span>
          <button className="icon-btn nav-dismiss" id="nav-dismiss" aria-label="ナビゲーションを閉じる"
            onClick={closeMenu}><FluentIcon name="x" /></button>
        </div>
        <nav aria-label="管理ナビゲーション">
          <div className="nav-group">
            <p className="nav-caption">管理</p>
            {renderLinks(managementScreens)}
          </div>
          {extensionScreens.length > 0 && (
            <div className="nav-group">
              <p className="nav-caption">アプリケーション</p>
              {renderLinks(extensionScreens)}
            </div>
          )}
        </nav>
      </aside>

      <main className="console-main" id="main-content" tabIndex={-1} {...inert}>
        <div className="screen breadcrumb-wrapper">
          <nav className="breadcrumb" aria-label="パンくずリスト">
            <a href="#/overview">ホーム</a><FluentIcon name="chevronRight" />
            <span aria-current="page">{activeScreen.label}</span>
          </nav>
        </div>
        <Flashbar />
        <ActiveScreen key={activeScreen.id} />
      </main>
      {headerPanel === "search" && <ConsoleSearch screens={visibleScreens} onClose={closePanel} onNavigate={(route) => {
        closePanel();
        navigate(route);
        requestAnimationFrame(() => {
          document.getElementById("main-content")?.focus();
          if (route.startsWith("overview?activity=")) document.getElementById("activity-title")?.scrollIntoView();
        });
      }} />}
      {headerPanel === "notifications" && <Modal title="通知" onClose={closePanel} variant="drawer">
        {store.notifications.length ? <ul className="header-notifications">{store.notifications.map((flash) => (
          <li className={`flash flash-${flash.kind}`} key={flash.id}>
            <FluentIcon name={notificationIcons[flash.kind]} />{flash.text}
          </li>
        ))}</ul> : <p>現在の通知はありません。</p>}
      </Modal>}
      {headerPanel === "account" && <Modal title="アカウント" onClose={closePanel}
        footer={<button className="btn secondary" onClick={logout}><FluentIcon name="logOut" />ログアウト</button>}>
        <div className="account-summary"><Avatar email={auth.email} size={32} />
          <div><strong>{auth.email}</strong><em>{ROLE_LABEL[auth.role]}</em></div>
        </div>
      </Modal>}
    </div>
  );
}

export default function App({ screens = [] }: { screens?: readonly ConsoleScreen[] }) {
  const registeredScreens = [...coreScreens];
  for (const screen of screens) {
    if (!/^[a-z][a-z0-9-]*$/.test(screen.id) || registeredScreens.some(({ id }) => id === screen.id)) {
      throw new Error(`Invalid or duplicate Suzume screen ID: ${screen.id}`);
    }
    registeredScreens.push(screen);
  }

  return <StoreProvider><Shell screens={registeredScreens} /></StoreProvider>;
}
