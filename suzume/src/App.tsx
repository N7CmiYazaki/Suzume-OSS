import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { FluentIcon, FluentNavIcon } from "./components/FluentIcon";
import { api } from "./api/client";
import { Avatar, Flashbar } from "./components/ui";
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
  { id: "overview", label: "概要", icon: <FluentNavIcon name="layoutDashboard" />, selectedIcon: <FluentNavIcon name="layoutDashboard" selected />, Component: Overview },
  {
    id: "users",
    label: "ユーザー",
    icon: <FluentNavIcon name="users" />, selectedIcon: <FluentNavIcon name="users" selected />,
    Component: UsersScreen,
    isVisible: (auth) => auth.role === "administrator",
  },
  { id: "roles", label: "ロールと権限", icon: <FluentNavIcon name="shieldCheck" />, selectedIcon: <FluentNavIcon name="shieldCheck" selected />, Component: RolesScreen },
];

function Shell({ screens }: { screens: readonly ConsoleScreen[] }) {
  const store = useStore();
  const [mobileNav, setMobileNav] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  useEffect(() => {
    const breakpoint = window.matchMedia("(max-width: 900px)");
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
      onClick={() => navigate(screen.id)}>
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
    store.setAuth(null);
  };

  return (
    <div className={`console ${store.navDocked ? "nav-docked" : "nav-flyout"} ${mobileNav ? "nav-open" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobileNav) {
          closeMenu();
        }
      }}>
      {mobileNav && <div className="nav-scrim" aria-hidden="true" onClick={closeMenu} />}
      <aside className="sidenav" id="console-navigation">
        <div className="nav-header">
          <button className="brand" onClick={() => navigate("overview")}>
            <span className="brand-mark" aria-hidden="true">雀</span><strong>Suzume<span>.</span></strong>
          </button>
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
        <div className="nav-foot">
          <div className="account-summary">
            <Avatar email={auth.email} size={34} />
            <div><strong title={auth.email}>{auth.email}</strong><em>{ROLE_LABEL[auth.role]}</em></div>
          </div>
          <button className="icon-btn" aria-label="ログアウト" title="ログアウト" onClick={logout}><FluentIcon name="logOut" /></button>
        </div>
      </aside>

      <div className="console-body" {...(mobileNav ? { inert: "" } : {})}>
        <header className="topbar">
          <button className="icon-btn nav-toggle" id="nav-toggle" aria-label="ナビゲーションを切り替え"
            aria-expanded={compact ? mobileNav : store.navDocked} aria-controls="console-navigation"
            onClick={() => {
              if (compact) {
                setMobileNav(!mobileNav);
              } else {
                store.setNavDocked(!store.navDocked);
                setMobileNav(false);
              }
            }}>
            {(compact ? mobileNav : store.navDocked) ? <FluentIcon name="panelLeftClose" /> : <FluentIcon name="panelLeft" />}
            <span className="nav-toggle-label">メニュー</span>
          </button>
          <nav className="breadcrumb" aria-label="パンくずリスト">
            <button onClick={() => navigate("overview")}>Suzume</button>
            <FluentIcon name="chevronRight" />
            <span aria-current="page">{activeScreen.label}</span>
          </nav>
          <div className="topbar-space" />
          <button className="icon-btn" aria-label="テーマを切り替え" title="テーマを切り替え"
            onClick={() => store.setTheme(store.theme === "light" ? "dark" : "light")}>
            {store.theme === "light" ? <FluentIcon name="moon" /> : <FluentIcon name="sun" />}
          </button>
          <button className="icon-btn topbar-logout" aria-label="ログアウト" title="ログアウト" onClick={logout}><FluentIcon name="logOut" /></button>
        </header>
        <main className="console-main" id="main-content" tabIndex={-1}>
          <Flashbar />
          <ActiveScreen key={activeScreen.id} />
        </main>
      </div>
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
