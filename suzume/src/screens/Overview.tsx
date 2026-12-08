import { useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { api, toUser } from "../api/client";
import { InviteUserButton } from "../components/InviteUserButton";
import { InfoBar } from "../components/ui";
import { SolarIcon } from "../components/SolarIcon";
import { useStore } from "../store";
import { ROLE_LABEL, ROLES } from "../types";
import { ActivityPanel } from "./ActivityPanel";

type IconName = ComponentProps<typeof SolarIcon>["name"];
const today = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const tagLabels = { administrator: "Admin", editor: "Editor", viewer: "Viewer" };

function MetricCard({ label, icon, children }: { label: string; icon: IconName; children: ReactNode }) {
  return (
    <div className="metric-card">
      <dt>{label}<SolarIcon name={icon} size={18} /></dt>
      <dd>{children}</dd>
    </div>
  );
}

function SecurityCheck({ icon, tone, title, children, link, href }: {
  icon: IconName; tone: string; title: string; children: ReactNode; link: string; href: string;
}) {
  return (
    <li className="security-check">
      <span className={`check-icon ${tone}`}><SolarIcon name={icon} size={18} /></span>
      <div><h3>{title}</h3><p>{children}</p>
        <a className="check-link" href={href}>{link}<SolarIcon name="arrowRight" size={14} /></a>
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
          <span className={`status-pill mode-badge ${demo ? "caution" : "positive"}`}>
            <i aria-hidden="true" />{demo ? "デモモード" : "API モード"}
          </span>
        </div>
        <InviteUserButton disabled={Boolean(apiToken) && !ready && !failed} />
      </header>

      {canAdmin && failed && <InfoBar tone="error" title="ユーザーの集計を取得できませんでした"
        action={<button className="btn secondary" onClick={() => {
          setFailedToken(undefined);
          setRetry((attempt) => attempt + 1);
        }}>再試行</button>}>
        API への接続を確認し、もう一度お試しください。
      </InfoBar>}
      {canAdmin && ready && total > 0 && (
        <InfoBar tone={missing ? "warning" : "success"}
          title={missing ? "要対応：二要素認証" : "二要素認証の登録完了"}
          action={missing > 0 && <a className="check-link" href="#/users?totp=missing">
            未登録アカウントを確認<SolarIcon name="arrowRight" size={16} />
          </a>}>
          {enrollmentNote}
        </InfoBar>
      )}

      <section aria-labelledby="summary-title">
        <header className="summary-head">
          <h2 id="summary-title">アカウントの概要</h2>
          <span className="summary-date"><SolarIcon name="calendar" size={14} />{today.format(new Date())}</span>
        </header>
        <dl className={`metric-grid ${canAdmin ? "" : "personal-metrics"}`} aria-busy={canAdmin && !ready && !failed}>
          {canAdmin && <>
            <MetricCard label="有効なユーザー" icon="users">
              <div className="metric-main"><strong className="metric-value">{ready ? active : "—"}</strong>
                {ready && total > 0 && <span className={`status-pill ${active ? "positive" : "neutral"}`}>
                  {Math.round(active * 100 / total)}% アクティブ</span>}
              </div>
              <small className="metric-note">{ready ? `全 ${total} 件のアカウント` : pending}</small>
            </MetricCard>
            <MetricCard label="TOTP 登録済み" icon="keyRound">
              <div className="metric-main"><strong className="metric-value">{ready ? enrolled : "—"}
                {ready && <small> / {total}</small>}</strong>
                {ready && total > 0 && <span className={`status-pill ${missing ? "caution" : "positive"}`}>
                  <SolarIcon name={missing ? "shieldWarning" : "check"} size={14} />{missing ? "未設定あり" : "全員登録済み"}</span>}
              </div>
              {ready && total > 0 ? <div className="coverage">
                <progress value={enrolled} max={total} aria-label="TOTP 登録率" /><span>{coverage}%</span>
              </div> : <small className="metric-note">{ready ? "対象アカウントなし" : pending}</small>}
            </MetricCard>
          </>}
          <MetricCard label="ロール" icon="layers">
            <div className="metric-main"><strong className="metric-value">{ROLES.length}</strong></div>
            <div className="role-tags">{ROLES.map((role) => <span key={role}>{tagLabels[role]}</span>)}</div>
          </MetricCard>
          <MetricCard label="現在のロール" icon="userRound">
            <div className="metric-main"><span className="current-role"><SolarIcon name="shieldCheck" size={18} />{ROLE_LABEL[auth.role]}</span></div>
            <small className="metric-note account-email" title={auth.email}>{auth.email}</small>
          </MetricCard>
        </dl>
      </section>

      <div className="operations-grid">
        <ActivityPanel />
        <section className="dashboard-panel security-panel" aria-labelledby="security-title">
          <header className="dashboard-panel-head"><h2 id="security-title"><SolarIcon name="shieldCheck" size={19} />セキュリティチェック</h2></header>
          <ul>
            {canAdmin && <SecurityCheck icon={ready && total ? (missing ? "shieldWarning" : "check") : "keyRound"}
              tone={ready && total ? (missing ? "caution" : "positive") : "neutral"} title="二要素認証の登録"
              href={ready && missing ? "#/users?totp=missing" : "#/users"} link={ready && missing ? "未登録ユーザーを確認" : "ユーザー一覧を確認"}>
              {enrollmentNote}
            </SecurityCheck>}
            {canAdmin ? <SecurityCheck icon="keyRound" tone="accent" title="管理者権限の棚卸し"
              href="#/users?role=administrator" link="管理者を確認">
              {ready ? `対象の管理者アカウントは ${admins} 件です。` : "管理者に付与された追加権限を確認できます。"}
            </SecurityCheck> : <SecurityCheck icon="shieldCheck" tone="accent" title="自分のアクセス権"
              href="#/roles" link="ロールと権限を確認">
              {ROLE_LABEL[auth.role]} に許可されている操作を確認できます。
            </SecurityCheck>}
          </ul>
        </section>
      </div>
    </div>
  );
}
