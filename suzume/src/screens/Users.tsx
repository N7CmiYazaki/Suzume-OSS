import {useDevelopmentUsers, Pending} from "../api/operations"
import {useQueryClient} from "@tanstack/react-query"
import { Button, Select } from "@fluentui/react-components";
import { useState, useEffect } from "react";
import { FluentIcon } from "../components/FluentIcon";
import { api, toUser } from "../api/client";
import { InviteUserButton } from "../components/InviteUserButton";
import { Avatar, InfoBar, Modal, StatusBadge } from "../components/ui";
import { useStore } from "../store";
import { PERMISSION_LABEL, ROLE_LABEL, ROLES, type Permission, type Role, type User } from "../types";
import type { RecoveryRequestResponse } from "../generated/api-types";

const permissions = Object.keys(PERMISSION_LABEL) as Permission[];

export function UsersScreen() {
  const store = useStore();
  const [disableUser, setDisableUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [disableError, setDisableError] = useState("");
  const [saveError, setSaveError] = useState("");
  const filters = new URLSearchParams(store.routeQuery);
  const query = filters.get("q") ?? "";
  const detailId = filters.get("user");
  const roleFilter = filters.get("role") ?? "";
  const totpFilter = filters.get("totp") ?? "";
  const changeFilter = (key: string, value: string, replace = false) => {
    if (value) filters.set(key, value);
    else filters.delete(key);
    store.navigate(filters.size ? `users?${filters}` : "users", replace);
  };
  const statusFilter = filters.get("status") ?? "";
  const filtered = Boolean(query || roleFilter || totpFilter || statusFilter);
  const token = store.auth?.accessToken ?? "";
  const remote=useDevelopmentUsers(store.canAdmin)
  const cache=useQueryClient()
  const demo = store.auth?.mode === "demo";
  const accounts=store.users
  const detailUser=accounts.find((user)=>user.id===detailId)
  const patchUser = (id: string, patch: Partial<User>) => {
    if(!demo)void cache.invalidateQueries({queryKey:["users"]})
    store.setUsers((users) => users.map((user) => user.id === id ? { ...user, ...patch } : user));
  };

  const changeRole = async (user: User, role: Role) => {
    if (!store.canManageUsers) return;
    setSaveError("");
    if (demo) {
      patchUser(user.id, { role, permissions: [] });
    } else {
      const result = await api.updateUser(user.id, { role }, token);
      if (!result.ok) return setSaveError(result.error.message);
      patchUser(user.id, toUser(result.data));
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
    if (demo) {
      patchUser(user.id, { permissions });
    } else {
      setBusy(true);
      const result = await api.updateUser(user.id, { permissions }, token);
      setBusy(false);
      if (!result.ok) return setSaveError(result.error.message);
      patchUser(user.id, toUser(result.data));
    }
    store.recordActivity("permissionsChanged");
    store.flash("success", `${user.email} の権限を更新しました`);
  };

  const confirmDisable = async () => {
    if (!disableUser) return;
    setDisableError("");
    if (!demo) {
      setBusy(true);
      const result = await api.disableUser(disableUser.id, token);
      setBusy(false);
      if (!result.ok) return setDisableError(result.error.message);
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

  if(!demo && !remote.isSuccess)return <Pending query={remote}/>
  const search = query.trim().toLowerCase();
  const visibleUsers = accounts.filter((user) =>
    (user.email.toLowerCase().includes(search) || user.id.toLowerCase().includes(search)) &&
    (!roleFilter || user.role === roleFilter) &&
    (!statusFilter || user.status === statusFilter) &&
    (!totpFilter || (user.totpEnabled ? "enrolled" : "missing") === totpFilter));

  return (
    <div className="screen">
      <div className="page-head">
        <div><h1>ユーザー管理</h1>
          <p className="page-desc">ユーザーのロール、追加権限、二要素認証の登録状況を確認できます。</p>
        </div>
        <InviteUserButton />
      </div>

      {saveError && <InfoBar tone="error" title="変更を保存できませんでした">
        {saveError} 設定を確認し、もう一度操作してください。
      </InfoBar>}
      <RecoveryPanel/>
      <div className="collection">
        <div className="collection-toolbar">
          <label className="collection-search">
            <FluentIcon name="search" />
            <input type="search" aria-label="ユーザーを検索" placeholder="メールアドレスまたは ID"
              value={query} onChange={(event) => changeFilter("q", event.target.value, true)} />
          </label>
          <Select aria-label="ロールで絞り込む" value={roleFilter} onChange={(event) => changeFilter("role", event.target.value)}>
            <option value="">すべてのロール</option>
            {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </Select>
          <Select aria-label="TOTP 登録状況で絞り込む" value={totpFilter} onChange={(event) => changeFilter("totp", event.target.value)}>
            <option value="">すべての TOTP 登録状況</option>
            <option value="missing">TOTP 未登録</option>
            <option value="enrolled">TOTP 登録済み</option>
          </Select>
          <Select aria-label="状態で絞り込む" value={statusFilter} onChange={(event) => changeFilter("status", event.target.value)}>
            <option value="">すべての状態</option>
            <option value="active">有効</option>
            <option value="disabled">無効</option>
          </Select>
          {filtered && <Button appearance="subtle" onClick={() => store.navigate("users")}>絞り込みを解除</Button>}
        </div>
        <div className="table-scroll" role="region" aria-label="ユーザー一覧">
          <table className="data-table users-table" role="table" aria-label="ユーザー一覧">
            <thead role="rowgroup"><tr role="row"><th scope="col">ユーザー</th><th scope="col">ロール</th><th scope="col">追加権限</th><th scope="col">TOTP</th><th scope="col">状態</th><th scope="col" className="actions-col">操作</th></tr></thead>
            <tbody role="rowgroup">
              {visibleUsers.length === 0 && <tr role="row"><td role="cell" className="table-empty" colSpan={6}>
                {filtered ? "条件に一致するユーザーがいません。" : "表示できるユーザーがいません。"}
              </td></tr>}
              {visibleUsers.map((user) => (
              <tr role="row" key={user.id}>
                <td role="cell" className="user-identity"><span className="user-cell"><Avatar email={user.email} /><span><button className="user-detail-link" aria-haspopup="dialog" onClick={() => changeFilter("user", user.id)}>{user.email}</button><em>{user.id}</em></span></span></td>
                <td role="cell"><span className="user-field-label">ロール</span>
                  {!store.canManageUsers || user.email === store.auth?.email
                    ? <StatusBadge>{ROLE_LABEL[user.role]}</StatusBadge>
                    : <Select value={user.role} disabled={busy}
                  aria-label={`${user.email} のロール`} onChange={(event) => void changeRole(user, event.target.value as Role)}>
                    {ROLES.map((role) => <option value={role} key={role}>{ROLE_LABEL[role]}</option>)}
                  </Select>}</td>
                <td role="cell"><span className="user-field-label">追加権限</span>{user.role === "administrator" ? permissions.map((permission) => (
                  <label key={permission}>
                    <input type="checkbox" checked={user.permissions.includes(permission)}
                      aria-label={`${user.email} の${PERMISSION_LABEL[permission]}権限`}
                      disabled={busy || !store.canManageUsers || user.email === store.auth?.email}
                      onChange={(event) => void changePermission(user, permission, event.target.checked)} />
                    {PERMISSION_LABEL[permission]}
                  </label>
                )) : "—"}</td>
                <td role="cell"><span className="user-field-label">TOTP</span><StatusBadge tone={user.totpEnabled ? "success" : "warning"}>{user.totpEnabled ? "登録済み" : "未登録"}</StatusBadge></td>
                <td role="cell"><span className="user-field-label">状態</span><StatusBadge tone={user.status === "active" ? "success" : "error"}>{user.status === "active" ? "有効" : "無効"}</StatusBadge></td>
                <td role="cell" className="actions-col"><span className="user-field-label">操作</span>
                  <div className="row-btns">
                    <button className="icon-btn danger" title="ユーザーを無効化"
                      disabled={!store.canManageUsers || user.email === store.auth?.email || user.status === "disabled"}
                      onClick={() => { setDisableError(""); setDisableUser(user); }}><FluentIcon name="trash2" /></button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="collection-footer" role="status">{visibleUsers.length} 件 / 全 {accounts.length} 件</div>
      </div>

      {!store.canManageUsers && <p className="modal-note">ユーザーの作成・ロール変更・停止には「ユーザー管理」権限が必要です。</p>}

      {detailUser && <Modal title="ユーザーの詳細" variant="drawer" onClose={() => changeFilter("user", "", true)}>
        <div className="account-summary"><Avatar email={detailUser.email} size={32} />
          <strong>{detailUser.email}</strong>
        </div>
        <dl className="account-details">
          <div><dt>ユーザー ID</dt><dd>{detailUser.id}</dd></div>
          <div><dt>ロール</dt><dd><StatusBadge>{ROLE_LABEL[detailUser.role]}</StatusBadge></dd></div>
          <div><dt>追加権限</dt><dd>{detailUser.permissions.map((permission) => PERMISSION_LABEL[permission]).join("、") || "なし"}</dd></div>
          <div><dt>TOTP</dt><dd><StatusBadge tone={detailUser.totpEnabled ? "success" : "warning"}>{detailUser.totpEnabled ? "登録済み" : "未登録"}</StatusBadge></dd></div>
          <div><dt>状態</dt><dd><StatusBadge tone={detailUser.status === "active" ? "success" : "error"}>{detailUser.status === "active" ? "有効" : "無効"}</StatusBadge></dd></div>
        </dl>
      </Modal>}

      {disableUser && (
        <Modal title="ユーザーを無効化" onClose={() => setDisableUser(null)}
          footer={<><Button className="btn secondary" onClick={() => setDisableUser(null)}>キャンセル</Button>
            <Button className="btn danger" disabled={busy} onClick={() => void confirmDisable()}><FluentIcon name="trash2" />無効化する</Button></>}>
          {disableError && <InfoBar tone="error" title="無効化できませんでした">{disableError} もう一度お試しください。</InfoBar>}
          <p>{disableUser.email} を無効化します。{demo ? "再読み込みで初期状態に戻ります。" : "ログインできなくなり、既存セッションも失効します。"}</p>
        </Modal>
      )}
    </div>
  );
}

export function RecoveryPanel(){
  const store = useStore();
  const token = store.auth?.accessToken ?? "";
  const [saveError,setSaveError] = useState("");
  const [recoveryRequests, setRecoveryRequests] = useState<RecoveryRequestResponse[]>([]);
  const [reviewRequest, setReviewRequest] = useState<RecoveryRequestResponse | null>(null);
  const [identityMethod, setIdentityMethod] = useState("");
  const [verificationNotes, setVerificationNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [issuedToken, setIssuedToken] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  useEffect(() => {
    if (!token || !store.canManageUsers) return;
    let cancelled = false;
    void api.recoveryRequests(token).then((result) => {
      if (cancelled) return;
      if (result.ok) setRecoveryRequests(result.data);
      else store.flash("error", result.error.message);
    });
    return () => { cancelled = true; };
  }, [store.canManageUsers, token]);
  const approveRecovery = async () => {
    if (!reviewRequest || reviewBusy) return;
    setReviewBusy(true);
    setSaveError("");
    const result = await api.approveRecovery(
      reviewRequest.id,
      identityMethod.trim(),
      verificationNotes.trim(),
      token,
    );
    setReviewBusy(false);
    if (!result.ok) return setSaveError(result.error.message);
    setIssuedToken(result.data.recovery_token);
    setRecoveryRequests((items) => items.map((item) =>
      item.id === reviewRequest.id ? { ...item, status: "approved" } : item));
  };

  const rejectRecovery = async () => {
    if (!reviewRequest || reviewBusy) return;
    setReviewBusy(true);
    setSaveError("");
    const result = await api.rejectRecovery(reviewRequest.id, rejectionReason.trim(), token);
    setReviewBusy(false);
    if (!result.ok) return setSaveError(result.error.message);
    setRecoveryRequests((items) => items.map((item) =>
      item.id === reviewRequest.id ? { ...item, status: "rejected" } : item));
    setReviewRequest(null);
  };
  return <>
    {saveError && <p role="alert">{saveError}</p>}
      {store.canManageUsers && recoveryRequests.length > 0 && <div className="collection recovery-collection">
        <div className="section-heading"><h2>アカウント復旧申請</h2><span>{recoveryRequests.filter((request) => request.status === "pending_verification").length} 件確認待ち</span></div>
        <div className="recovery-request-list">
          {recoveryRequests.map((request) => <article key={request.id}>
            <div>
              <strong>{request.email}</strong>
              <p>{request.details}</p>
              <span>申請 {new Date(request.created_at).toLocaleString("ja-JP")}・有効期限 {new Date(request.expires_at).toLocaleString("ja-JP")}</span>
            </div>
            <StatusBadge tone={request.status === "pending_verification" ? "warning" : request.status === "completed" ? "success" : "neutral"}>
              {request.status === "pending_verification" ? "本人確認待ち"
                : request.status === "approved" ? "承認済み"
                  : request.status === "completed" ? "完了"
                    : "却下"}
            </StatusBadge>
            {request.status === "pending_verification" && <Button onClick={() => {
              setReviewRequest(request);
              setIdentityMethod("");
              setVerificationNotes("");
              setRejectionReason("");
              setIssuedToken("");
              setSaveError("");
            }}>本人確認を行う</Button>}
          </article>)}
        </div>
      </div>}
      {reviewRequest && <Modal title="本人確認とアカウント復旧" variant="drawer" onClose={() => setReviewRequest(null)}
        footer={issuedToken
          ? <Button appearance="primary" onClick={() => setReviewRequest(null)}>完了</Button>
          : <>
            <Button className="btn danger" disabled={reviewBusy || rejectionReason.trim().length < 1} onClick={() => void rejectRecovery()}>申請を却下</Button>
            <Button appearance="primary" disabled={reviewBusy || identityMethod.trim().length < 3 || verificationNotes.trim().length < 10}
              onClick={() => void approveRecovery()}>本人確認して承認</Button>
          </>}>
        <div className="account-summary"><Avatar email={reviewRequest.email} size={32} /><strong>{reviewRequest.email}</strong></div>
        <p>{reviewRequest.details}</p>
        {saveError && <InfoBar tone="error" title="復旧操作を保存できませんでした">{saveError}</InfoBar>}
        {issuedToken ? <>
          <InfoBar tone="success" title="本人確認を完了しました">このトークンを本人に安全な連絡経路で渡してください。15分後に失効し、再表示できません。</InfoBar>
          <label className="field">
            <span className="field-name">一度限りの復旧トークン</span>
            <textarea readOnly rows={3} value={issuedToken} onFocus={(event) => event.currentTarget.select()} />
          </label>
        </> : <>
          <label className="field">
            <span className="field-name">本人確認方法</span>
            <input required minLength={3} maxLength={200} value={identityMethod}
              onChange={(event) => setIdentityMethod(event.target.value)}
              placeholder="登録済み電話番号への折返し確認など" />
          </label>
          <label className="field">
            <span className="field-name">確認内容・判断根拠</span>
            <textarea required minLength={10} maxLength={2000} rows={4} value={verificationNotes}
              onChange={(event) => setVerificationNotes(event.target.value)} />
          </label>
          <label className="field">
            <span className="field-name">却下する場合の理由</span>
            <textarea minLength={1} maxLength={2000} rows={3} value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)} />
          </label>
        </>}
      </Modal>}
  </>
}
