import { useEffect, useState } from "react";
import { SolarIcon } from "../components/SolarIcon";
import { api, apiConfigured, toUser } from "../api/client";
import { InviteUserButton } from "../components/InviteUserButton";
import { Avatar, Field, InfoBar, Modal } from "../components/ui";
import { useStore } from "../store";
import { PERMISSION_LABEL, ROLE_LABEL, ROLES, type Permission, type Role, type User } from "../types";
import { sha256Hex } from "../util";

const permissions = Object.keys(PERMISSION_LABEL) as Permission[];

export function UsersScreen() {
  const store = useStore();
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [disableUser, setDisableUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [disableError, setDisableError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [query, setQuery] = useState("");
  const filters = new URLSearchParams(store.routeQuery);
  const roleFilter = filters.get("role") ?? "";
  const totpFilter = filters.get("totp") ?? "";
  const changeFilter = (key: string, value: string) => {
    if (value) filters.set(key, value);
    else filters.delete(key);
    store.navigate(filters.size ? `users?${filters}` : "users");
  };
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
    setSaveError("");
    if (apiActive) {
      const result = await api.updateUser(user.id, { role }, token);
      if (!result.ok) return setSaveError(result.error.message);
      patchUser(user.id, toUser(result.data));
    } else {
      patchUser(user.id, { role, permissions: role === "administrator" ? user.permissions : [] });
    }
    store.recordActivity("roleChanged");
    store.flash("success", `${user.email} のロールを ${role} に変更しました`);
  };

  const changePermission = async (user: User, permission: Permission, enabled: boolean) => {
    if (!store.canManageUsers || user.role !== "administrator" || user.email === store.auth?.email) return;
    setSaveError("");
    const permissions = enabled
      ? [...user.permissions, permission]
      : user.permissions.filter((item) => item !== permission);
    setBusy(true);
    if (apiActive) {
      const result = await api.updateUser(user.id, { permissions }, token);
      setBusy(false);
      if (!result.ok) return setSaveError(result.error.message);
      patchUser(user.id, toUser(result.data));
    } else {
      patchUser(user.id, { permissions });
      setBusy(false);
    }
    store.recordActivity("permissionsChanged");
    store.flash("success", `${user.email} の権限を更新しました`);
  };

  const confirmDisable = async () => {
    if (!disableUser) return;
    setDisableError("");
    setBusy(true);
    if (apiActive) {
      const result = await api.disableUser(disableUser.id, token);
      setBusy(false);
      if (!result.ok) return setDisableError(result.error.message);
    } else {
      setBusy(false);
    }
    patchUser(disableUser.id, { status: "disabled" });
    store.recordActivity("userDisabled");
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
    (!statusFilter || user.status === statusFilter) &&
    (!totpFilter || (user.totpEnabled ? "enrolled" : "missing") === totpFilter));

  return (
    <div className="screen">
      <div className="page-head">
        <div><h1>ユーザー管理</h1>
          <p className="page-desc">アカウント、認証状態、ロールと有効/無効状態を管理します。</p>
        </div>
        <InviteUserButton />
      </div>

      {saveError && <InfoBar tone="error" title="変更を保存できませんでした">
        {saveError} 設定を確認し、もう一度操作してください。
      </InfoBar>}
      <div className="collection">
        <div className="collection-toolbar">
          <label className="collection-search">
            <SolarIcon name="search" size={17} />
            <input type="search" aria-label="ユーザーを検索" placeholder="メールアドレスまたは ID"
              value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <select aria-label="ロールで絞り込む" value={roleFilter} onChange={(event) => changeFilter("role", event.target.value)}>
            <option value="">すべてのロール</option>
            {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </select>
          <select aria-label="TOTP 登録状況で絞り込む" value={totpFilter} onChange={(event) => changeFilter("totp", event.target.value)}>
            <option value="">すべての TOTP 登録状況</option>
            <option value="missing">TOTP 未登録</option>
            <option value="enrolled">TOTP 登録済み</option>
          </select>
          <select aria-label="状態で絞り込む" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">すべての状態</option>
            <option value="active">有効</option>
            <option value="disabled">無効</option>
          </select>
        </div>
        <div className="table-scroll" role="region" aria-label="ユーザー一覧">
          <table className="data-table users-table" role="table" aria-label="ユーザー一覧">
            <thead role="rowgroup"><tr role="row"><th scope="col">ユーザー</th><th scope="col">ロール</th><th scope="col">追加権限</th><th scope="col">TOTP</th><th scope="col">状態</th><th scope="col" className="actions-col">操作</th></tr></thead>
            <tbody role="rowgroup">
              {visibleUsers.length === 0 && <tr role="row"><td role="cell" className="table-empty" colSpan={6}>
                {search || roleFilter || statusFilter || totpFilter ? "条件に一致するユーザーがいません。" : "表示できるユーザーがいません。"}
              </td></tr>}
              {visibleUsers.map((user) => (
              <tr role="row" key={user.id}>
                <td role="cell" className="user-identity"><span className="user-cell"><Avatar email={user.email} /><span><strong>{user.email}</strong><em>{user.id}</em></span></span></td>
                <td role="cell"><span className="user-field-label">ロール</span><select value={user.role} disabled={busy || !store.canManageUsers || user.email === store.auth?.email}
                  aria-label={`${user.email} のロール`} onChange={(event) => void changeRole(user, event.target.value as Role)}>
                    {ROLES.map((role) => <option value={role} key={role}>{role} — {ROLE_LABEL[role]}</option>)}
                  </select></td>
                <td role="cell"><span className="user-field-label">追加権限</span>{user.role === "administrator" ? permissions.map((permission) => (
                  <label key={permission}>
                    <input type="checkbox" checked={user.permissions.includes(permission)}
                      aria-label={`${user.email} の${PERMISSION_LABEL[permission]}権限`}
                      disabled={busy || !store.canManageUsers || user.email === store.auth?.email}
                      onChange={(event) => void changePermission(user, permission, event.target.checked)} />
                    {PERMISSION_LABEL[permission]}
                  </label>
                )) : "—"}</td>
                <td role="cell"><span className="user-field-label">TOTP</span><span className={`chip ${user.totpEnabled ? "ok" : "warning"}`}><SolarIcon name={user.totpEnabled ? "check" : "shieldWarning"} size={16} />{user.totpEnabled ? "登録済み" : "未登録"}</span></td>
                <td role="cell"><span className="user-field-label">状態</span><span className={`chip ${user.status === "active" ? "ok" : "danger-chip"}`}><SolarIcon name={user.status === "active" ? "check" : "x"} size={16} />{user.status === "active" ? "有効" : "無効"}</span></td>
                <td role="cell" className="actions-col"><span className="user-field-label">操作</span>
                  <div className="row-btns">
                    {!apiActive && <button className="icon-btn" title="パスワードを再設定" disabled={!store.canManageUsers}
                      onClick={() => { setResetUser(user); setNewPassword(""); }}><SolarIcon name="keyRound" size={15} /></button>}
                    <button className="icon-btn danger" title="ユーザーを無効化"
                      disabled={!store.canManageUsers || user.email === store.auth?.email || user.status === "disabled"}
                      onClick={() => { setDisableError(""); setDisableUser(user); }}><SolarIcon name="trash2" size={15} /></button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="collection-footer" role="status">{visibleUsers.length} 件 / 全 {store.users.length} 件</div>
      </div>

      {!store.canManageUsers && <p className="modal-note">ユーザーの作成・ロール変更・停止には「ユーザー管理」権限が必要です。</p>}

      {resetUser && (
        <Modal title={`${resetUser.email} — パスワード再設定`} onClose={() => setResetUser(null)}
          footer={<><button className="btn secondary" onClick={() => setResetUser(null)}>キャンセル</button>
            <button className="btn primary" disabled={newPassword.length < 12} onClick={async () => {
              patchUser(resetUser.id, { passwordHash: await sha256Hex(newPassword) });
              setResetUser(null);
              store.recordActivity("passwordReset");
              store.flash("success", "パスワードを再設定しました");
            }}><SolarIcon name="shieldCheck" size={14} />再設定</button></>}>
          <Field label="新しいパスワード" hint="12文字以上"><input autoFocus type="password" value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" /></Field>
        </Modal>
      )}

      {disableUser && (
        <Modal title="ユーザーを無効化" onClose={() => setDisableUser(null)}
          footer={<><button className="btn secondary" onClick={() => setDisableUser(null)}>キャンセル</button>
            <button className="btn danger" disabled={busy} onClick={() => void confirmDisable()}><SolarIcon name="trash2" size={14} />無効化する</button></>}>
          {disableError && <InfoBar tone="error" title="無効化できませんでした">{disableError} もう一度お試しください。</InfoBar>}
          <p>{disableUser.email} を無効化します。ログインできなくなり、APIモードでは既存セッションも失効します。</p>
        </Modal>
      )}
    </div>
  );
}
