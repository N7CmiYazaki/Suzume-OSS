import { useState } from "react";
import {
  Bell, CircleHelp, Command, Eye, Globe, KeyRound, Layers, LogOut, Menu as MenuIcon, Moon,
  Search, Server, Sun, UserRound,
} from "lucide-react";
import { useStore } from "../store";
import { api, apiConfigured } from "../api/client";
import { INITIAL_PASSWORD } from "../data";
import { ROLE_LABEL } from "../types";
import { Avatar, Field, Kbd, Menu, Modal, Picker } from "../ui";
import { sha256Hex } from "../util";
import { NotificationPanel } from "./Panels";

export function TopBar({ onToggleNav }: { onToggleNav: () => void }) {
  const s = useStore();
  const [notifOpen, setNotifOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwError, setPwError] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  const changePassword = async () => {
    setPwError("");
    if (pwNew.length < 12) { setPwError("新しいパスワードは12文字以上にしてください。"); return; }
    if (pwNew !== pwConfirm) { setPwError("新しいパスワードが一致しません。"); return; }
    setPwBusy(true);
    if (apiConfigured() && s.auth?.mode === "api") {
      const res = await api.changePassword({ current_password: pwCurrent, new_password: pwNew }, s.auth.accessToken ?? "");
      setPwBusy(false);
      if (!res.ok) { setPwError(res.error.message); return; }
      setPwOpen(false);
      s.flash("success", "パスワードを変更しました。全セッションが失効したため、再ログインしてください");
      s.setAuth(null);
      return;
    }
    const me = s.users.find((u) => u.email === s.auth?.email);
    if (!me) { setPwBusy(false); setPwError("アカウントが見つかりません。"); return; }
    const currentOk = me.passwordHash ? me.passwordHash === await sha256Hex(pwCurrent) : pwCurrent === INITIAL_PASSWORD;
    if (!currentOk) { setPwBusy(false); setPwError("現在のパスワードが正しくありません。"); return; }
    const hash = await sha256Hex(pwNew);
    s.setUsers((us) => us.map((u) => u.id === me.id ? { ...u, passwordHash: hash } : u));
    s.log("パスワード変更", "user", me.id, me.name);
    setPwBusy(false);
    setPwOpen(false);
    setPwCurrent(""); setPwNew(""); setPwConfirm("");
    s.flash("success", "パスワードを変更しました");
  };
  const unread = s.notices.filter((n) => !n.read).length;
  const dark = document.documentElement.dataset.theme === "dark";

  return (
    <header className="topbar" role="banner">
      <button className="icon-btn nav-toggle" aria-label="ナビゲーションの開閉 / 固定切替" onClick={onToggleNav}>
        <MenuIcon size={18} />
      </button>
      <button className="brand" onClick={() => s.navigate("overview")} aria-label="Kotobuki コンソール ホーム">
        <span className="brand-seal" aria-hidden>寿</span>
        <span className="brand-word">kotobuki<span>.</span></span>
        <span className="brand-sub">console</span>
      </button>

      <div className="scope-pickers" aria-label="スコープ">
        <Picker label="site" icon={<Layers size={13} />} value={s.prefs.site}
          options={[{ value: "mirai-journal", label: "mirai-journal" }, { value: "mirai-press", label: "mirai-press" }]}
          onChange={(v) => { s.setPrefs({ site: v }); s.flash("info", `サイトを ${v} に切り替えました`); }} />
        <Picker label="locale" icon={<Globe size={13} />} value={s.prefs.locale}
          options={[{ value: "ja", label: "ja — 日本語" }, { value: "en", label: "en — English" }]}
          onChange={(v) => s.setPrefs({ locale: v as "ja" | "en" })} />
        <Picker label="env" icon={<Server size={13} />} value={s.prefs.env}
          options={[{ value: "preview", label: "preview (編集)" }, { value: "publish", label: "publish (本番)" }]}
          onChange={(v) => { s.setPrefs({ env: v as "preview" | "publish" }); s.flash(v === "publish" ? "warning" : "info", v === "publish" ? "本番環境スコープに切り替えました。変更は即配信されます" : "プレビュー環境スコープに戻りました"); }} />
      </div>

      <button className="global-search" onClick={() => s.setPaletteOpen(true)} aria-label="グローバル検索 (コマンドパレット)">
        <Search size={15} />
        <span>検索 / コマンド…</span>
        <Kbd><Command size={10} />K</Kbd>
      </button>

      <div className="top-actions">
        <button className="btn ghost sm reader-btn" aria-label="読者面プレビューを開く" onClick={() => s.openReader({ mode: "front" })}>
          <Eye size={15} /><span>読者面</span>
        </button>
        <button className="icon-btn" aria-label="ダークモード切替"
          onClick={() => s.setPrefs({ theme: dark ? "light" : "dark" })}>
          {dark ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button className={`icon-btn ${notifOpen ? "active" : ""}`} aria-label={`通知 ${unread}件未読`} onClick={() => setNotifOpen((v) => !v)}>
          <Bell size={17} />
          {unread > 0 && <i className="bell-dot">{unread}</i>}
        </button>
        <button className={`icon-btn help-btn ${s.prefs.helpOpen ? "active" : ""}`} aria-label="ヘルプパネル"
          onClick={() => s.setPrefs({ helpOpen: !s.prefs.helpOpen })}>
          <CircleHelp size={17} />
        </button>
        <Menu
          trigger={
            <button className="account-btn" aria-label="アカウントメニュー">
              <Avatar name={s.auth?.email ?? "?"} hue={0} size={28} />
              <span className="account-meta"><strong>{s.auth?.email ?? "未ログイン"}</strong><em>{s.auth ? ROLE_LABEL[s.auth.role] : ""}</em></span>
            </button>
          }
          items={[
            { label: s.prefs.navDocked ? "左ナビをフローティングに" : "左ナビを固定 (docked)", icon: <MenuIcon size={14} />, onClick: () => s.setPrefs({ navDocked: !s.prefs.navDocked }) },
            { label: s.prefs.density === "regular" ? "密度: コンパクトに切替" : "密度: 標準に切替", icon: <Layers size={14} />, onClick: () => s.setPrefs({ density: s.prefs.density === "regular" ? "compact" : "regular" }) },
            { label: "テーマ: システムに合わせる", icon: <Globe size={14} />, onClick: () => s.setPrefs({ theme: "auto" }) },
            { label: "パスワード変更", icon: <KeyRound size={14} />, onClick: () => { setPwCurrent(""); setPwNew(""); setPwConfirm(""); setPwError(""); setPwOpen(true); } },
            { label: "ユーザーとロール", icon: <UserRound size={14} />, onClick: () => s.navigate("users") },
            { label: "デモデータをリセット", icon: <Server size={14} />, onClick: () => s.resetAll() },
            { label: "ログアウト", icon: <LogOut size={14} />, onClick: () => { if (s.auth?.mode === "api") { if (s.auth.refreshToken) void api.logout(s.auth.refreshToken); else void api.logoutSession(); } s.setAuth(null); } },
          ]}
        />
      </div>
      {notifOpen && <NotificationPanel onClose={() => setNotifOpen(false)} />}
      {pwOpen && (
        <Modal title="パスワード変更" onClose={() => setPwOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setPwOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={pwBusy || !pwCurrent || pwNew.length < 12 || pwNew !== pwConfirm} onClick={() => void changePassword()}>
              <KeyRound size={14} />{pwBusy ? "変更中…" : "変更する"}
            </button>
          </>}>
          <Field label="現在のパスワード"><input type="password" autoFocus value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="新しいパスワード" hint="12文字以上"><input type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} autoComplete="new-password" /></Field>
          <Field label="新しいパスワード (確認)"><input type="password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} autoComplete="new-password" /></Field>
          {pwError && <p className="login-error" role="alert">{pwError}</p>}
          <p className="modal-note">{apiConfigured() ? "変更すると全セッションが失効し、再ログインが必要になります (§4.6)。" : "ローカル認証のパスワードが更新されます。"}</p>
        </Modal>
      )}
    </header>
  );
}