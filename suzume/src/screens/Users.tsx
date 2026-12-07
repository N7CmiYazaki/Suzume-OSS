import { useEffect, useState } from "react";
import { KeyRound, Search, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { api, apiConfigured, toUser } from "../api/client";
import { Avatar, Field, Modal } from "../components/ui";
import { useStore } from "../store";
import { PERMISSION_LABEL, ROLE_LABEL, ROLES, type Permission, type Role, type User } from "../types";
import { sha256Hex, uid } from "../util";

const permissions = Object.keys(PERMISSION_LABEL) as Permission[];

export function UsersScreen() {
  const store = useStore();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ email: "", password: "", role: "editor" as Role });
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [disableUser, setDisableUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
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
  }, [apiActive, store.canAdmin, token]);

  const patchUser = (id: string, patch: Partial<User>) => {
    store.setUsers((users) => users.map((user) => user.id === id ? { ...user, ...patch } : user));
  };

  const changeRole = async (user: User, role: Role) => {
    if (!store.canManageUsers) return;
    if (apiActive) {
      const result = await api.updateUser(user.id, { role }, token);
      if (!result.ok) return store.flash("error", result.error.message);
      patchUser(user.id, toUser(result.data));
    } else {
      patchUser(user.id, { role, permissions: role === "administrator" ? user.permissions : [] });
    }
    store.flash("success", `${user.email} のロールを ${role} に変更しました`);
  };

  const changePermission = async (user: User, permission: Permission, enabled: boolean) => {
    if (!store.canManageUsers || user.role !== "administrator" || user.email === store.auth?.email) return;
    const permissions = enabled
      ? [...user.permissions, permission]
      : user.permissions.filter((item) => item !== permission);
    setBusy(true);
    if (apiActive) {
      const result = await api.updateUser(user.id, { permissions }, token);
      setBusy(false);
      if (!result.ok) return store.flash("error", result.error.message);
      patchUser(user.id, toUser(result.data));
    } else {
      patchUser(user.id, { permissions });
      setBusy(false);
    }
    store.flash("success", `${user.email} の権限を更新しました`);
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
        status: "active", permissions: [], totpEnabled: false, passwordHash,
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
          <div><h1>ユーザー管理</h1>
            <p className="page-desc">ユーザー一覧は Administrator が参照できます。</p>
          </div>
        </div>
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const visibleUsers = store.users.filter((user) =>
    (user.email.toLowerCase().includes(search) || user.id.toLowerCase().includes(search)) &&
    (!roleFilter || user.role === roleFilter) &&
    (!statusFilter || user.status === statusFilter));

  return (
    <div className="screen">
      <div className="page-head">
        <div><h1>ユーザー管理</h1>
          <p className="page-desc">アカウント、認証状態、ロールと有効/無効状態を管理します。</p>
        </div>
        <button className="btn primary" disabled={!store.canManageUsers}
          onClick={() => { setInvite({ email: "", password: "", role: "editor" }); setInviteOpen(true); }}>
          <UserPlus size={15} />ユーザーを追加
        </button>
      </div>

      <div className="collection">
        <div className="collection-toolbar">
          <label className="collection-search">
            <Search size={17} aria-hidden="true" />
            <input type="search" aria-label="ユーザーを検索" placeholder="メールアドレスまたは ID"
              value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <select aria-label="ロールで絞り込む" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
            <option value="">すべてのロール</option>
            {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </select>
          <select aria-label="状態で絞り込む" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">すべての状態</option>
            <option value="active">有効</option>
            <option value="disabled">無効</option>
          </select>
        </div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="ユーザー一覧">
          <table className="data-table users-table">
            <thead><tr><th>ユーザー</th><th>ロール</th><th>追加権限</th><th>TOTP</th><th>状態</th><th className="actions-col">操作</th></tr></thead>
            <tbody>
              {visibleUsers.length === 0 && <tr><td className="table-empty" colSpan={6}>
                {search || roleFilter || statusFilter ? "条件に一致するユーザーがいません。" : "表示できるユーザーがいません。"}
              </td></tr>}
              {visibleUsers.map((user) => (
              <tr key={user.id}>
                <td><span className="user-cell"><Avatar email={user.email} /><span><strong>{user.email}</strong><em>{user.id}</em></span></span></td>
                <td><select value={user.role} disabled={busy || !store.canManageUsers || user.email === store.auth?.email}
                  aria-label={`${user.email} のロール`} onChange={(event) => void changeRole(user, event.target.value as Role)}>
                    {ROLES.map((role) => <option value={role} key={role}>{role} — {ROLE_LABEL[role]}</option>)}
                  </select></td>
                <td>{user.role === "administrator" ? permissions.map((permission) => (
                  <label key={permission}>
                    <input type="checkbox" checked={user.permissions.includes(permission)}
                      aria-label={`${user.email} の${PERMISSION_LABEL[permission]}権限`}
                      disabled={busy || !store.canManageUsers || user.email === store.auth?.email}
                      onChange={(event) => void changePermission(user, permission, event.target.checked)} />
                    {PERMISSION_LABEL[permission]}
                  </label>
                )) : "—"}</td>
                <td><span className={`chip ${user.totpEnabled ? "ok" : "warning"}`}>{user.totpEnabled ? "登録済み" : "未登録"}</span></td>
                <td><span className={`chip ${user.status === "active" ? "ok" : "danger-chip"}`}>{user.status === "active" ? "有効" : "無効"}</span></td>
                <td className="actions-col">
                  <div className="row-btns">
                    {!apiActive && <button className="icon-btn" title="パスワードを再設定" disabled={!store.canManageUsers}
                      onClick={() => { setResetUser(user); setNewPassword(""); }}><KeyRound size={15} /></button>}
                    <button className="icon-btn danger" title="ユーザーを無効化"
                      disabled={!store.canManageUsers || user.email === store.auth?.email || user.status === "disabled"}
                      onClick={() => setDisableUser(user)}><Trash2 size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="collection-footer" role="status">{visibleUsers.length} 件 / 全 {store.users.length} 件</div>
      </div>

      {!store.canManageUsers && <p className="modal-note">ユーザーの作成・ロール変更・停止には「ユーザー管理」権限が必要です。</p>}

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
            {ROLES.map((role) => <option key={role} value={role}>{role} — {ROLE_LABEL[role]}</option>)}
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
