import { useState, type ComponentType, type ReactNode } from "react";
import { LogOut, Menu, Moon, ShieldCheck, Sun, Users, LayoutDashboard, LogIn } from "lucide-react";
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
  Component: ComponentType;
  isVisible?: (auth: AuthState) => boolean;
}

const coreScreens: readonly ConsoleScreen[] = [
  { id: "overview", label: "概要", icon: <LayoutDashboard size={16} />, Component: Overview },
  {
    id: "users",
    label: "ユーザー",
    icon: <Users size={16} />,
    Component: UsersScreen,
    isVisible: (auth) => auth.role === "administrator",
  },
  { id: "roles", label: "ロールと権限", icon: <ShieldCheck size={16} />, Component: RolesScreen },
];

function Shell({ screens }: { screens: readonly ConsoleScreen[] }) {
  const store = useStore();
  const [mobileNav, setMobileNav] = useState(false);
  const auth = store.auth;
  if (!auth) return <LoginScreen />;

  const visibleScreens = screens.filter((screen) => screen.isVisible?.(auth) ?? true);
  const activeScreen = visibleScreens.find((screen) => screen.id === store.route) ?? coreScreens[0];
  const ActiveScreen = activeScreen.Component;

  const logout = () => {
    if (store.auth?.mode === "api" && store.auth.refreshToken) {
      void api.logout(store.auth.refreshToken);
    }
    store.setAuth(null);
  };

  return (
    <div className={`console ${store.navDocked ? "nav-docked" : "nav-flyout"}`}>
      <header className="topbar">
        <button className="icon-btn nav-toggle" aria-label="ナビゲーションを切り替え"
          onClick={() => {
            if (store.navDocked) {
              store.setNavDocked(false);
              setMobileNav(true);
            } else {
              setMobileNav((value) => !value);
            }
          }}>
          <Menu size={18} />
        </button>
        <button className="brand" onClick={() => store.navigate("overview")}>
          <span className="brand-mark">雀</span><strong>Suzume<span>.</span></strong>
        </button>
        <div className="topbar-space" />
        <button className="icon-btn" aria-label="テーマを切り替え"
          onClick={() => store.setTheme(store.theme === "light" ? "dark" : "light")}>
          {store.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
        </button>
        <div className="account-summary"><Avatar email={auth.email} /><span><strong>{auth.email}</strong><em>{ROLE_LABEL[auth.role]}</em></span></div>
        <button className="icon-btn" aria-label="ログアウト" onClick={logout}><LogOut size={17} /></button>
      </header>

      <div className="console-body">
        {(!store.navDocked && mobileNav) && <button className="nav-scrim" aria-label="ナビゲーションを閉じる" onClick={() => setMobileNav(false)} />}
        <aside className={`sidenav ${store.navDocked ? "docked" : "flyout"} ${!store.navDocked && mobileNav ? "open" : ""}`}>
          <nav aria-label="管理ナビゲーション">
            <p className="nav-caption">Access foundation</p>
            {visibleScreens.map((screen) => (
              <button key={screen.id} className={`nav-link ${activeScreen.id === screen.id ? "active" : ""}`}
                aria-current={activeScreen.id === screen.id ? "page" : undefined}
                onClick={() => { store.navigate(screen.id); setMobileNav(false); }}>
                {screen.icon}<span>{screen.label}</span>
              </button>
            ))}
          </nav>
          <div className="nav-foot">
            <LogIn size={14} /><span>Auth base v0.1</span>
            <button className="text-btn" onClick={() => store.setNavDocked(!store.navDocked)}>
              {store.navDocked ? "ナビをフローティング" : "ナビを固定"}
            </button>
          </div>
        </aside>
        <main className="console-main" id="main-content">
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
