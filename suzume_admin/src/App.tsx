import { useState } from "react";
import { LogOut, Menu, Moon, ShieldCheck, Sun, Users, LayoutDashboard, LogIn } from "lucide-react";
import { api } from "./api/client";
import { Avatar, Flashbar } from "./components/ui";
import { LoginScreen } from "./screens/Login";
import { Overview } from "./screens/Overview";
import { RolesScreen } from "./screens/Roles";
import { UsersScreen } from "./screens/Users";
import { StoreProvider, useStore } from "./store";
import { ROLE_LABEL, type ScreenId } from "./types";

const screens: { id: ScreenId; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "概要", icon: <LayoutDashboard size={16} /> },
  { id: "users", label: "ユーザー", icon: <Users size={16} /> },
  { id: "roles", label: "ロールと権限", icon: <ShieldCheck size={16} /> },
];

function Shell() {
  const store = useStore();
  const [mobileNav, setMobileNav] = useState(false);
  if (!store.auth) return <LoginScreen />;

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
          <span className="brand-mark">雀</span><strong>Suzume<span>.</span></strong><small>admin</small>
        </button>
        <div className="topbar-space" />
        <button className="icon-btn" aria-label="テーマを切り替え"
          onClick={() => store.setTheme(store.theme === "light" ? "dark" : "light")}>
          {store.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
        </button>
        <div className="account-summary"><Avatar email={store.auth.email} /><span><strong>{store.auth.email}</strong><em>{ROLE_LABEL[store.auth.role]}</em></span></div>
        <button className="icon-btn" aria-label="ログアウト" onClick={logout}><LogOut size={17} /></button>
      </header>

      <div className="console-body">
        {(!store.navDocked && mobileNav) && <button className="nav-scrim" aria-label="ナビゲーションを閉じる" onClick={() => setMobileNav(false)} />}
        <aside className={`sidenav ${store.navDocked ? "docked" : "flyout"} ${!store.navDocked && mobileNav ? "open" : ""}`}>
          <nav aria-label="管理ナビゲーション">
            <p className="nav-caption">Access foundation</p>
            {screens.filter((screen) => screen.id !== "users" || store.canAdmin).map((screen) => (
              <button key={screen.id} className={`nav-link ${store.route === screen.id ? "active" : ""}`}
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
          {store.route === "overview" ? <Overview /> : store.route === "users" ? <UsersScreen /> : <RolesScreen />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
