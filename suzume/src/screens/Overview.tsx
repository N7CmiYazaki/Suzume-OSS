import { KeyRound, ShieldCheck, Users, Workflow } from "lucide-react";
import { apiConfigured } from "../api/client";
import { useStore } from "../store";
import { ROLE_LABEL } from "../types";

export function Overview() {
  const store = useStore();
  const active = store.users.filter((user) => user.status === "active").length;
  const disabled = store.users.length - active;
  return (
    <div className="screen">
      <div className="page-head">
        <div><p className="eyebrow">Foundation / Overview</p><h1>管理基盤</h1>
          <p className="page-desc">認証、TOTP、ユーザー、ロールを他のアプリへ組み込むための共通コンソールです。</p>
        </div>
        <span className={`connection-badge ${apiConfigured() ? "online" : ""}`}>
          <i />{apiConfigured() ? "API mode" : "Demo mode"}
        </span>
      </div>

      <div className="metric-grid">
        <article className="metric-card"><Users size={19} /><span>ユーザー</span><strong>{store.users.length}</strong><em>有効 {active} / 無効 {disabled}</em></article>
        <article className="metric-card"><ShieldCheck size={19} /><span>ロール</span><strong>4</strong><em>サーバー/APIとUIで共通</em></article>
        <article className="metric-card"><KeyRound size={19} /><span>TOTP</span><strong>{store.users.filter((u) => u.totpEnabled).length}</strong><em>二段階認証登録済み</em></article>
        <article className="metric-card"><Workflow size={19} /><span>現在の権限</span><strong className="role-metric">{ROLE_LABEL[store.auth!.role]}</strong><em>{store.auth!.email}</em></article>
      </div>

      <section className="panel intro-panel">
        <div><h2>組み込み済みの基盤機能</h2><p>ブラウザUI、API、OpenAPI、永続化マイグレーションを一つの独立アプリとして保持しています。</p></div>
        <div className="feature-list">
          <span>Argon2id パスワード</span><span>TOTP + リカバリーコード</span>
          <span>JWT + Refresh rotation</span><span>ロールベース認可</span>
          <span>ユーザー停止 / セッション失効</span><span>OpenAPI / Swagger UI</span>
        </div>
      </section>
    </div>
  );
}
