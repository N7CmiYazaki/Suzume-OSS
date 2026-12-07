import { useEffect, useState } from "react";
import { api, toUser } from "../api/client";
import { InviteUserButton } from "../components/InviteUserButton";
import { SolarIcon } from "../components/SolarIcon";
import { useStore } from "../store";
import { ROLE_LABEL, ROLES } from "../types";

export function Overview() {
  const { auth, canAdmin, users, setUsers } = useStore();
  const apiToken = auth?.mode === "api" && canAdmin ? auth.accessToken : undefined;
  const [loadedToken, setLoadedToken] = useState<string>();
  const [failedToken, setFailedToken] = useState<string>();

  useEffect(() => {
    if (!apiToken) return;
    let cancelled = false;
    void api.listUsers(apiToken).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setUsers(result.data.map(toUser));
        setLoadedToken(apiToken);
        setFailedToken(undefined);
      } else {
        setFailedToken(apiToken);
      }
    });
    return () => { cancelled = true; };
  }, [apiToken, setUsers]);

  if (!auth) return null;
  const demo = auth.mode === "demo";
  const ready = demo || (apiToken !== undefined && loadedToken === apiToken);
  const failed = apiToken !== undefined && failedToken === apiToken;
  const activeUsers = users.filter((user) => user.status === "active").length;
  const enrolledUsers = users.filter((user) => user.totpEnabled).length;

  return (
    <div className="screen overview-screen">
      <header className="page-head overview-header">
        <div>
          <h1>管理ダッシュボード</h1>
          <span className={`connection-badge ${demo ? "mode-demo" : "mode-api"}`}>
            <i aria-hidden="true" />{demo ? "デモモード" : "API モード"}
          </span>
        </div>
        <InviteUserButton disabled={Boolean(apiToken) && !ready && !failed} />
      </header>

      <section className="overview-section" aria-labelledby="summary-title">
        <h2 id="summary-title">概要</h2>
        <dl className="summary-grid" aria-busy={canAdmin && !ready && !failed}>
          {canAdmin && <>
            <div><dt><SolarIcon name="users" size={17} />有効なユーザー</dt><dd>{ready ? activeUsers : "—"}{ready && <small>全 {users.length} 件</small>}</dd></div>
            <div><dt><SolarIcon name="keyRound" size={17} />TOTP 登録済み</dt><dd>{ready ? enrolledUsers : "—"}{ready && <small>全 {users.length} 件</small>}</dd></div>
          </>}
          <div><dt><SolarIcon name="shieldCheck" size={17} />ロール</dt><dd>{ROLES.length}<small>種類</small></dd></div>
          <div><dt><SolarIcon name="userRound" size={17} />現在のロール</dt><dd className="summary-role">{ROLE_LABEL[auth.role]}</dd></div>
        </dl>
        {canAdmin && failed && <p className="login-error" role="alert">ユーザーの集計を取得できませんでした。</p>}
      </section>
    </div>
  );
}
