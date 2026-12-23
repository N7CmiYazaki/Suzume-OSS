import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { plugins } from "./plugins";
import { Pending,useRead,pref,type Policy } from "./api/operations";
import { Audit } from "./screens/Audit";
import { Directory } from "./screens/Directory";
import { Matrix } from "./screens/Matrix";
import { Account,Accept } from "./screens/Account";
import "./screens/Operations.css";
import NavigationView from "@evanpatchouli/react-winui/navigation-view";
import { ConsoleTheme, Sparrow } from "./components/Design";
import { Button } from "@fluentui/react-components";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { FluentIcon, FluentNavIcon } from "./components/FluentIcon";
import { ConsoleSearch } from "./components/ConsoleSearch";
import { api } from "./api/client";
import { Avatar, Flashbar, Modal, StatusBadge, notificationIcons } from "./components/ui";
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
  {id:"audit",label:"監査ログ",icon:<FluentNavIcon name="clipboardList"/>,Component:Audit},
  {id:"account",label:"マイプロフィール",icon:<FluentIcon name="userRound"/>,Component:Account},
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
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!store.auth || mobileNav || document.querySelector("dialog[open]")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setHeaderPanel("search");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [store.auth, mobileNav]);
  const auth = store.auth;
  const config=useRead<Policy>("console")
  const policy=config.data
  const activePlugins=plugins()
  const allowed=activePlugins.flatMap(plugin=>[...plugin.screens,...(plugin.settings?[plugin.settings]:[])].filter(screen=>!("permission" in screen)||!screen.permission||policy?.effective?.includes(String(screen.permission))))
  useEffect(()=>{
    if(!auth?.accessToken)return
    const cleanup=plugins().map(p=>p.activate?.())
    return ()=>cleanup.forEach(stop=>stop?.())
  },[auth?.accessToken])
  if(store.route==="accept"&&import.meta.env.VITE_PUBLIC_DEMO!=="true")return <Accept/>
  if(auth?.mode==="api"&&!policy)return <div className="login-screen"><Pending query={config}/>{config.error&&<Button onClick={()=>store.setAuth(null)}>ログインに戻る</Button>}</div>
  if (!auth) return <LoginScreen />;

  const english=localStorage.getItem(pref(auth.email,"language"))==="en-US"
  const names:Record<string,string>={overview:"Overview",roles:"Roles and permissions",users:"Users",audit:"Audit log",account:"My profile"}
  const label=(s:ConsoleScreen)=>english&&names[s.id]||s.label
  const visibleScreens = screens.filter((screen) => {
   if(screen.id==="users"&&policy?.persistent)return policy.effective.some(k=>k==="users.read"||k==="users.create")
   if(screen.id==="audit")return policy?.effective?.includes("audit.read")
   if(screen.id==="account")return auth.mode==="api"
   return (screen.isVisible?.(auth)??true)&&(!activePlugins.some(p=>p.screens.includes(screen)||p.settings===screen)||allowed.includes(screen))
  });
  const activeScreen = visibleScreens.find((screen) => screen.id === store.route) ?? coreScreens[0];
  const ActiveScreen = policy?.persistent&&activeScreen.id==="users"?Directory:policy?.persistent&&activeScreen.id==="roles"?Matrix:activeScreen.Component;
  const managementScreens = visibleScreens.filter((screen) => coreScreens.includes(screen));
  const extensionScreens = visibleScreens.filter((screen) => !coreScreens.includes(screen));

  const navigate = (id: string) => {
    store.navigate(id);
    if (mobileNav) requestAnimationFrame(() => document.getElementById("main-content")?.focus());
    setMobileNav(false);
  };

  const renderLinks = (items: readonly ConsoleScreen[]) => items.map((screen) => (
    <NavigationView.Item key={screen.id} value={screen.id} label={label(screen)}
      aria-label={label(screen)} title={label(screen)}
      icon={activeScreen.id === screen.id ? screen.selectedIcon ?? screen.icon : screen.icon}
      onClick={() => navigate(screen.id)} />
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
  const brand = (
    <button className="brand" onClick={() => navigate("overview")}>
      <Sparrow /><strong>Suzume.</strong>
    </button>
  );

  return (
    <div className={`console ${store.navDocked ? "nav-docked" : "nav-compact"} ${mobileNav ? "nav-open" : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mobileNav) closeMenu();
      }}>
      <header className="topbar" {...inert}>
        <div className="nav-heading">
          <button className="icon-btn nav-toggle" id="nav-toggle" aria-label="ナビゲーションを切り替え"
            aria-expanded={compact ? mobileNav : store.navDocked} aria-controls="console-navigation"
            onClick={() => compact ? setMobileNav(true) : store.setNavDocked(!store.navDocked)}>
            <FluentIcon name={(compact ? mobileNav : store.navDocked) ? "panelLeftClose" : "panelLeft"} />
          </button>
          {brand}
        </div>
        <div className="workspace-tools">
          <button className="global-search" aria-keyshortcuts="Control+k Meta+k" aria-haspopup="dialog" onClick={() => setHeaderPanel("search")}>
            <span className="sr-only">横断検索 </span><FluentIcon name="search" /><span>ユーザー、設定、操作履歴を検索</span><kbd>{navigator.platform.includes("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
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
        </div>
      </header>
      {mobileNav && <div className="nav-scrim" aria-hidden="true" onClick={closeMenu} />}
      <aside className="sidenav" id="console-navigation">
        <div className="nav-header">
          <button className="icon-btn nav-dismiss" id="nav-dismiss" aria-label="ナビゲーションを閉じる"
            onClick={closeMenu}><FluentIcon name="x" /></button>
          {brand}
        </div>
        <NavigationView paneDisplayMode="expanded" paneOpen={compact || store.navDocked}
          value={activeScreen.id} showPaneToggle={false} paneAriaLabel="管理ナビゲーション"
          paneHeader={<p className="nav-caption">{english?"Administration":"管理コンソール"}</p>}>
          {renderLinks(managementScreens)}
          {extensionScreens.length > 0 && <NavigationView.Separator />}
          {renderLinks(extensionScreens)}
        </NavigationView>
        <div className="nav-landscape" aria-hidden="true" />
      </aside>

      <main className="console-main" id="main-content" tabIndex={-1} {...inert}>
        <div className="screen breadcrumb-wrapper">
          <nav className="breadcrumb" aria-label="パンくずリスト">
            <a href="#/overview">{english?"Home":"ホーム"}</a><FluentIcon name="chevronRight" />
            <span aria-current="page">{label(activeScreen)}</span>
          </nav>
          {auth.mode === "demo" && <StatusBadge tone="neutral">公開デモ</StatusBadge>}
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
        footer={auth.mode === "demo"
          ? <Button onClick={() => window.location.reload()}>デモを初期状態に戻す</Button>
          : <Button className="btn secondary" onClick={logout}><FluentIcon name="logOut" />ログアウト</Button>}>
        {auth.mode === "demo" && <p>変更はこのタブ内だけに反映され、再読み込みで消えます。</p>}
        {auth.mode==="api"&&<Button onClick={()=>{closePanel();navigate("account")}}>マイプロフィール</Button>}
        <div className="account-summary"><Avatar email={auth.email} size={32} />
          <div><strong>{auth.email}</strong><em>{policy?.role??ROLE_LABEL[auth.role]}</em></div>
        </div>
      </Modal>}
    </div>
  );
}

export default function App({ screens = [] }: { screens?: readonly ConsoleScreen[] }) {
  const registeredScreens = [...coreScreens];
  for (const screen of [...screens,...plugins().flatMap(p=>[...p.screens,...(p.settings?[p.settings]:[])])]) {
    if (!/^[a-z][a-z0-9-]*$/.test(screen.id) || registeredScreens.some(({ id }) => id === screen.id)) {
      throw new Error(`Invalid or duplicate Suzume screen ID: ${screen.id}`);
    }
    registeredScreens.push(screen);
  }

  return <StoreProvider><ConsoleTheme><Session screens={registeredScreens}/></ConsoleTheme></StoreProvider>;
}
function Session({screens}:{screens:ConsoleScreen[]}){
 const {auth}=useStore()
 return <Cache key={auth?.accessToken??auth?.mode} screens={screens}/>
}
function Cache({screens}:{screens:ConsoleScreen[]}){
 const [client]=useState(()=>new QueryClient())
 return <QueryClientProvider client={client}><Shell screens={screens}/></QueryClientProvider>
}
