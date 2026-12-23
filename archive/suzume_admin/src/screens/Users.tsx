import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { api, apiConfigured, toUser } from "../api/client";
import { Avatar, Field, Modal } from "../components/ui";
import { useStore } from "../store";
import { ROLE_LABEL, type Role, type User } from "../types";
import { sha256Hex, uid } from "../util";

const roles: Role[] = ["super_admin", "admin", "editor", "viewer"];

export function UsersScreen() {
  const store = useStore();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ email: "", password: "", role: "editor" as Role });
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [disableUser, setDisableUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const apiActive = apiConfigured() && store.auth?.mode === "api";
  const token = store.auth?.accessToken ?? "";

  useEffect(() => {
    if (!apiActive || !store.canAdmin) return;
    let cancelled = false;
    void api.listUsers(token).then((result) => {
      if (cancelled) return;
      if (result.ok) store.setUsers(result.data.map(toUser));
      else store.flash("error", result.error.message);
    });
    return () => { cancelled = true; };
  }, [apiActive, token]);

  const patchUser = (id: string, patch: Partial<User>) => {
    store.setUsers((users) => users.map((user) => user.id === id ? { ...user, ...patch } : user));
  };

  const changeRole = async (user: User, role: Role) => {
    if (!store.canManageRoles) return;
    if (apiActive) {
      const result = await api.updateUser(user.id, { role }, token);
      if (!result.ok) return store.flash("error", result.error.message);
      patchUser(user.id, toUser(result.data));
    } else {
      patchUser(user.id, { role });
    }
    store.flash("success", `${user.email} のロールを ${role} に変更しました`);
  };

  const createUser = async () => {
    setBusy(true);
    if (apiActive) {
      const result = await api.createUser(invite, token);
      setBusy(false);
      if (!result.ok) return store.flash("error", result.error.message);
      store.setUsers((users) => [...users, toUser(result.data)]);
    } else {
      if (store.users.some((user) => user.email.toLowerCase() === invite.email.trim().toLowerCase())) {
        setBusy(false);
        return store.flash("error", "このメールアドレスのユーザーは登録済みです");
      }
      const passwordHash = await sha256Hex(invite.password);
      store.setUsers((users) => [...users, {
        id: uid("user"), email: invite.email.trim().toLowerCase(), role: invite.role,
        status: "active", totpEnabled: false, passwordHash,
      }]);
      setBusy(false);
    }
    setInviteOpen(false);
    store.flash("success", `${invite.email} を登録しました`);
  };

  const confirmDisable = async () => {
    if (!disableUser) return;
    setBusy(true);
    if (apiActive) {
      const result = await api.disableUser(disableUser.id, token);
      setBusy(false);
      if (!result.ok) return store.flash("error", result.error.message);
    } else {
      setBusy(false);
    }
    patchUser(disableUser.id, { status: "disabled" });
    store.flash("success", `${disableUser.email} を無効化しました`);
    setDisableUser(null);
  };

  if (!store.canAdmin) {
    return (
      <div className="screen">
        <div className="page-head">
          <div><p className="eyebrow">Access / Users</p><h1>ユーザー管理</h1>
            <p className="page-desc">ユーザー一覧の参照には `admin` 以上のロールが必要です。</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="page-head">
        <div><p className="eyebrow">Access / Users</p><h1>ユーザー管理</h1>
          <p className="page-desc">アカウント、認証状態、ロールと有効/無効状態を管理します。</p>
        </div>
        <button className="btn primary" disabled={!store.canManageRoles}
          onClick={() => { setInvite({ email: "", password: "", role: "editor" }); setInviteOpen(true); }}>
          <UserPlus size={15} />ユーザーを追加
        </button>
      </div>

      <div className="collection">
        <table className="data-table">
          <thead><tr><th>ユーザー</th><th>ロール</th><th>TOTP</th><th>状態</th><th className="actions-col">操作</th></tr></thead>
          <tbody>{store.users.map((user) => (
            <tr key={user.id}>
              <td><span className="user-cell"><Avatar email={user.email} /><span><strong>{user.email}</strong><em>{user.id}</em></span></span></td>
              <td><select value={user.role} disabled={!store.canManageRoles || user.email === store.auth?.email}
                aria-label={`${user.email} のロール`} onChange={(event) => void changeRole(user, event.target.value as Role)}>
                  {roles.map((role) => <option value={role} key={role}>{role} — {ROLE_LABEL[role]}</option>)}
                </select></td>
              <td><span className={`chip ${user.totpEnabled ? "ok" : "warning"}`}>{user.totpEnabled ? "登録済み" : "未登録"}</span></td>
              <td><span className={`chip ${user.status === "active" ? "ok" : "danger-chip"}`}>{user.status === "active" ? "有効" : "無効"}</span></td>
              <td className="actions-col">
                <div className="row-btns">
                  {!apiActive && <button className="icon-btn" title="パスワードを再設定" disabled={!store.canManageRoles}
                    onClick={() => { setResetUser(user); setNewPassword(""); }}><KeyRound size={15} /></button>}
                  <button className="icon-btn danger" title="ユーザーを無効化"
                    disabled={!store.canManageRoles || user.email === store.auth?.email || user.status === "disabled"}
                    onClick={() => setDisableUser(user)}><Trash2 size={15} /></button>
                </div>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      {!store.canManageRoles && <p className="modal-note">ユーザー作成・ロール変更・停止は `super_admin` のみ実行できます。</p>}

      {inviteOpen && (
        <Modal title="ユーザーを追加" onClose={() => setInviteOpen(false)}
          footer={<><button className="btn secondary" onClick={() => setInviteOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={busy || !invite.email.includes("@") || invite.password.length < 12}
              onClick={() => void createUser()}><UserPlus size={14} />{busy ? "登録中…" : "登録する"}</button></>}>
          <Field label="メールアドレス"><input type="email" autoFocus value={invite.email}
            onChange={(event) => setInvite({ ...invite, email: event.target.value })} placeholder="user@example.com" /></Field>
          <Field label="初期パスワード" hint="12文字以上">
            <input type="password" value={invite.password} onChange={(event) => setInvite({ ...invite, password: event.target.value })}
              autoComplete="new-password" />
          </Field>
          <Field label="ロール"><select value={invite.role} onChange={(event) => setInvite({ ...invite, role: event.target.value as Role })}>
            {roles.filter((role) => role !== "super_admin").map((role) => <option key={role} value={role}>{role} — {ROLE_LABEL[role]}</option>)}
          </select></Field>
          <p className="modal-note">APIモードでは初回ログイン時にTOTP登録が必要です。</p>
        </Modal>
      )}

      {resetUser && (
        <Modal title={`${resetUser.email} — パスワード再設定`} onClose={() => setResetUser(null)}
          footer={<><button className="btn secondary" onClick={() => setResetUser(null)}>キャンセル</button>
            <button className="btn primary" disabled={newPassword.length < 12} onClick={async () => {
              patchUser(resetUser.id, { passwordHash: await sha256Hex(newPassword) });
              setResetUser(null);
              store.flash("success", "パスワードを再設定しました");
            }}><ShieldCheck size={14} />再設定</button></>}>
          <Field label="新しいパスワード" hint="12文字以上"><input autoFocus type="password" value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" /></Field>
        </Modal>
      )}

      {disableUser && (
        <Modal title="ユーザーを無効化" onClose={() => setDisableUser(null)}
          footer={<><button className="btn secondary" onClick={() => setDisableUser(null)}>キャンセル</button>
            <button className="btn danger" disabled={busy} onClick={() => void confirmDisable()}><Trash2 size={14} />無効化する</button></>}>
          <p>{disableUser.email} を無効化します。ログインできなくなり、APIモードでは既存セッションも失効します。</p>
        </Modal>
      )}
    </div>
  );
}
