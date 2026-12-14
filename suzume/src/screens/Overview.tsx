import { Button } from "@fluentui/react-components";
import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { api, toUser } from "../api/client";
import { InviteUserButton } from "../components/InviteUserButton";
import { InfoBar, StatusBadge } from "../components/ui";
import { FluentIcon } from "../components/FluentIcon";
import { useStore } from "../store";
import { ROLE_LABEL, ROLES } from "../types";
import { ActivityPanel } from "./ActivityPanel";

type IconName = ComponentProps<typeof FluentIcon>["name"];
const today = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const tagLabels = { administrator: "Admin", editor: "Editor", viewer: "Viewer" };

function MetricCard({ label, icon, children }: { label: string; icon: IconName; children: ReactNode }) {
  return (
    <div className="metric-card">
      <dt><FluentIcon name={icon} />{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SecurityCheck({ icon, title, children, link, href }: {
  icon: IconName; title: string; children: ReactNode; link: string; href: string;
}) {
  return (
    <li className="security-check">
      <span className="check-icon"><FluentIcon name={icon} /></span>
      <div><h3>{title}</h3><p>{children}</p>
        <a className="check-link" href={href}>{link}<FluentIcon name="arrowRight" /></a>
      </div>
    </li>
  );
}

export function Overview() {
  const { auth, canAdmin, users, setUsers } = useStore();
  const apiToken = auth?.mode === "api" && canAdmin ? auth.accessToken : undefined;
  const [loadedToken, setLoadedToken] = useState<string>();
  const [failedToken, setFailedToken] = useState<string>();
  const [retry, setRetry] = useState(0);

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
  }, [apiToken, retry, setUsers]);

  if (!auth) return null;
  const demo = auth.mode === "demo";
  const ready = demo || (apiToken !== undefined && loadedToken === apiToken);
  const failed = apiToken !== undefined && failedToken === apiToken;
  const total = users.length;
  const active = users.filter((user) => user.status === "active").length;
  const enrolled = users.filter((user) => user.totpEnabled).length;
  const missing = total - enrolled;
  const admins = users.filter((user) => user.role === "administrator").length;
  const coverage = total ? Math.round(enrolled * 100 / total) : 0;
  const pending = failed ? "集計を取得できません" : "集計中…";
  let enrollmentNote = pending;
  if (ready) {
    enrollmentNote = !total ? "対象のアカウントはありません。" : "すべてのアカウントが登録済みです。";
    if (missing) enrollmentNote = `${missing} 件のアカウントで TOTP が未登録です。`;
  }

  return (
    <div className="screen overview-screen">
      <header className="page-head overview-header">
        <div className="overview-heading"><h1>管理ダッシュボード</h1>
          <StatusBadge tone="neutral">{demo ? "デモモード" : "API モード"}</StatusBadge>
        </div>
        <InviteUserButton disabled={Boolean(apiToken) && !ready && !failed} />
      </header>

      {canAdmin && failed && <InfoBar tone="error" title="ユーザーの集計を取得できませんでした"
        action={<Button className="btn secondary" onClick={() => {
          setFailedToken(undefined);
          setRetry((attempt) => attempt + 1);
        }}>再試行</Button>}>
        API への接続を確認し、もう一度お試しください。
      </InfoBar>}
      {canAdmin && ready && missing > 0 && (
        <InfoBar tone="warning" title="要対応：二要素認証"
          action={<a className="check-link" href="#/users?totp=missing">
            未登録アカウントを確認<FluentIcon name="arrowRight" />
          </a>}>
          {enrollmentNote}
        </InfoBar>
      )}

      <section aria-labelledby="summary-title">
        <header className="summary-head">
          <h2 id="summary-title">アカウントの概要</h2>
          <span className="summary-date"><FluentIcon name="calendar" />{today.format(new Date())}</span>
        </header>
        <dl className={`metric-grid ${canAdmin ? "" : "personal-metrics"}`} aria-busy={canAdmin && !ready && !failed}>
          {canAdmin && <>
            <MetricCard label="有効なユーザー" icon="users">
              <div className="metric-main"><strong className="metric-value">{ready ? active : "—"}</strong>
                {ready && total > 0 && <StatusBadge tone={active ? "success" : "neutral"}>
                  {Math.round(active * 100 / total)}% アクティブ</StatusBadge>}
              </div>
              <small className="metric-note">{ready ? `全 ${total} 件のアカウント` : pending}</small>
            </MetricCard>
            <MetricCard label="TOTP 登録済み" icon="keyRound">
              <div className="metric-main"><strong className="metric-value">{ready ? enrolled : "—"}
                {ready && <small> / {total}</small>}</strong>
                {ready && total > 0 && <StatusBadge tone={missing ? "warning" : "success"}>
                  {missing ? "未設定あり" : "全員登録済み"}</StatusBadge>}
              </div>
              {ready && total > 0 ? <div className="coverage">
                <progress value={enrolled} max={total} aria-label="TOTP 登録率" /><span>{coverage}%</span>
              </div> : <small className="metric-note">{ready ? "対象アカウントなし" : pending}</small>}
            </MetricCard>
          </>}
          <MetricCard label="ロール" icon="layers">
            <div className="metric-main"><strong className="metric-value">{ROLES.length}</strong></div>
            <div className="role-tags">{ROLES.map((role) => <StatusBadge key={role}>{tagLabels[role]}</StatusBadge>)}</div>
          </MetricCard>
          <MetricCard label="現在のロール" icon="userRound">
            <div className="metric-main"><StatusBadge><FluentIcon name="shieldCheck" />{ROLE_LABEL[auth.role]}</StatusBadge></div>
            <small className="metric-note account-email" title={auth.email}>{auth.email}</small>
          </MetricCard>
        </dl>
      </section>

      <div className="operations-grid">
        <ActivityPanel />
        <section className="dashboard-panel security-panel" aria-labelledby="security-title">
          <header className="dashboard-panel-head"><h2 id="security-title"><FluentIcon name="shieldCheck" />セキュリティチェック</h2></header>
          <ul>
            {canAdmin && <SecurityCheck icon={ready && total ? (missing ? "shieldWarning" : "check") : "keyRound"}
              title="二要素認証の登録"
              href={ready && missing ? "#/users?totp=missing" : "#/users"} link={ready && missing ? "未登録ユーザーを確認" : "ユーザー一覧を確認"}>
              {enrollmentNote}
            </SecurityCheck>}
            {canAdmin ? <SecurityCheck icon="keyRound" title="管理者権限の棚卸し"
              href="#/users?role=administrator" link="管理者を確認">
              {ready ? `対象の管理者アカウントは ${admins} 件です。` : "管理者に付与された追加権限を確認できます。"}
            </SecurityCheck> : <SecurityCheck icon="shieldCheck" title="自分のアクセス権"
              href="#/roles" link="ロールと権限を確認">
              {ROLE_LABEL[auth.role]} に許可されている操作を確認できます。
            </SecurityCheck>}
          </ul>
        </section>
      </div>
    </div>
  );
}
