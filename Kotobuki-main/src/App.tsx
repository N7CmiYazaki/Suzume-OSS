import { useEffect, useState } from "react";
import { ChevronRight, CircleHelp, Plus } from "lucide-react";
import { StoreProvider, SCREEN_LABEL, useStore } from "./store";
import { TopBar } from "./shell/TopBar";
import { SideNav } from "./shell/SideNav";
import { Flashbar, HelpPanel } from "./shell/Panels";
import { CommandPalette } from "./shell/Palette";
import { BottomDrawer } from "./shell/BottomDrawer";
import { ReaderOverlay } from "./reader/ReaderOverlay";
import { Overview } from "./screens/Overview";
import { PostsScreen } from "./screens/Posts";
import { Editor } from "./screens/Editor";
import { MediaScreen } from "./screens/Media";
import { TaxonomyScreen } from "./screens/Taxonomy";
import { FrontScreen } from "./screens/Front";
import { MenusScreen, RedirectsScreen } from "./screens/Menus";
import { CommentsScreen } from "./screens/Comments";
import { UsersScreen } from "./screens/Users";
import { ThemeScreen } from "./screens/Theme";
import { ActivityScreen, ImportScreen, LintScreen } from "./screens/Tools";
import { LoginScreen } from "./screens/Login";

function Shell() {
  const s = useStore();
  const [flyoutOpen, setFlyoutOpen] = useState(false);

  /* ⌘K / Ctrl+K でコマンドパレット (P6) */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        s.setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleNav = () => {
    if (s.prefs.navDocked) { s.setPrefs({ navDocked: false }); setFlyoutOpen(true); }
    else setFlyoutOpen((v) => !v);
  };

  if (!s.auth) return <LoginScreen />;

  const screen = s.route.screen;
  const editorPost = screen === "editor" && s.route.postId !== "new" ? s.posts.find((p) => p.id === s.route.postId) : null;

  const content =
    screen === "overview" ? <Overview /> :
    screen === "posts" ? <PostsScreen kind="post" /> :
    screen === "pages" ? <PostsScreen kind="page" /> :
    screen === "editor" ? <Editor key={s.route.postId ?? "new"} /> :
    screen === "media" ? <MediaScreen /> :
    screen === "taxonomy" ? <TaxonomyScreen /> :
    screen === "front" ? <FrontScreen /> :
    screen === "menus" ? <MenusScreen /> :
    screen === "redirects" ? <RedirectsScreen /> :
    screen === "comments" ? <CommentsScreen /> :
    screen === "users" ? <UsersScreen /> :
    screen === "theme" ? <ThemeScreen /> :
    screen === "import" ? <ImportScreen /> :
    screen === "logs" ? <ActivityScreen /> :
    <LintScreen />;

  return (
    <div className={`console ${s.prefs.navDocked ? "nav-docked" : "nav-flyout"} ${s.prefs.helpOpen ? "help-open" : ""} ${s.prefs.drawerOpen ? "drawer-open" : ""}`}>
      <a className="skip-link" href="#main-content">メインコンテンツへスキップ</a>
      <TopBar onToggleNav={toggleNav} />
      <div className="console-body">
        <SideNav flyoutOpen={flyoutOpen} onCloseFlyout={() => setFlyoutOpen(false)} />
        <main className="console-main" id="main-content">
          <Flashbar />
          <div className="crumb-row">
            <nav className="breadcrumb" aria-label="パンくず">
              <button onClick={() => s.navigate("overview")}>console</button>
              <ChevronRight size={12} />
              <span>{s.prefs.locale}</span>
              <ChevronRight size={12} />
              {screen === "editor" ? (
                <>
                  <button onClick={() => s.navigate("posts")}>記事</button>
                  <ChevronRight size={12} />
                  <strong>{editorPost ? editorPost.title.slice(0, 24) : "新規作成"}</strong>
                </>
              ) : <strong>{SCREEN_LABEL[screen]}</strong>}
            </nav>
            <button className={`icon-btn sm crumb-help ${s.prefs.helpOpen ? "active" : ""}`} aria-label="この画面のヘルプ"
              onClick={() => s.setPrefs({ helpOpen: !s.prefs.helpOpen })}>
              <CircleHelp size={15} />
            </button>
          </div>
          <div className="screen-scroll">{content}</div>
          <BottomDrawer />
        </main>
        {s.prefs.helpOpen && <HelpPanel />}
      </div>
      {(screen === "overview" || screen === "posts") && s.canEdit && (
        <button className="fab-create" aria-label="新しい記事を作成" onClick={() => s.navigate("editor", undefined, "new")}>
          <Plus size={22} />
        </button>
      )}
      {s.paletteOpen && <CommandPalette />}
      <ReaderOverlay />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}