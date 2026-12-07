import { ArrowUpRight, KeyRound, ShieldCheck, Users } from "lucide-react";
import { useStore } from "../store";
import { ROLE_LABEL, ROLES } from "../types";

export function Overview() {
  const { auth, canAdmin, navigate, users } = useStore();
  if (!auth) return null;

  const demo = auth.mode === "demo";
  const activeUsers = users.filter((user) => user.status === "active").length;
  const enrolledUsers = users.filter((user) => user.totpEnabled).length;

  return (
    <div className="screen overview-screen">
      <header className="overview-header">
        <div>
          <div className="connection-badge"><i aria-hidden="true" />{demo ? "デモモード" : "API モード"}</div>
          <h1>管理ダッシュボード</h1>
          <p>ユーザーとアクセス権限を管理します。</p>
        </div>
        <span className="overview-mark" aria-hidden="true">雀</span>
      </header>

      <section className="overview-section" aria-labelledby="management-title">
        <h2 id="management-title">管理メニュー</h2>
        <div className="management-grid">
          {canAdmin && (
            <button className="management-card" onClick={() => navigate("users")}>
              <span className="management-icon"><Users size={20} /></span>
              <span><strong>ユーザー</strong><small>アカウント、利用状態、二段階認証</small></span>
              <ArrowUpRight className="management-arrow" size={18} aria-hidden="true" />
            </button>
          )}
          <button className="management-card" onClick={() => navigate("roles")}>
            <span className="management-icon"><ShieldCheck size={20} /></span>
            <span><strong>ロールと権限</strong><small>各ロールで利用できる操作</small></span>
            <ArrowUpRight className="management-arrow" size={18} aria-hidden="true" />
          </button>
        </div>
      </section>

      <section className="overview-section" aria-labelledby="summary-title">
        <h2 id="summary-title">概要</h2>
        <dl className="summary-grid">
          {demo && canAdmin && <>
            <div><dt><Users size={16} />有効なユーザー</dt><dd>{activeUsers}<small>全 {users.length} 件</small></dd></div>
            <div><dt><KeyRound size={16} />TOTP 登録済み</dt><dd>{enrolledUsers}<small>全 {users.length} 件</small></dd></div>
          </>}
          <div><dt><ShieldCheck size={16} />ロール</dt><dd>{ROLES.length}<small>種類</small></dd></div>
          <div><dt>現在のロール</dt><dd className="summary-role">{ROLE_LABEL[auth.role]}</dd></div>
        </dl>
      </section>
    </div>
  );
}
