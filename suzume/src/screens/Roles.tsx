import { useEffect, useRef } from "react";
import { useStore } from "../store";
import { SolarIcon } from "../components/SolarIcon";
import { ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from "../types";

const permissions = [
  { label: "自分のプロフィール / パスワード", values: [true, true, true] },
  { label: "ユーザー一覧", values: [true, false, false] },
];

export function RolesScreen() {
  const { recordActivity } = useStore();
  const recorded = useRef(false);
  useEffect(() => {
    if (!recorded.current) recordActivity("rolesViewed");
    recorded.current = true;
  }, [recordActivity]);

  return (
    <div className="screen">
      <div className="page-head">
        <div><h1>ロールと権限</h1>
          <p className="page-desc">UIだけでなくAPIでも同じ権限ポリシーを強制します。</p>
        </div>
      </div>
      <div className="role-card-grid">
        {ROLES.map((role) => (
          <article className="role-card" key={role}>
            <span className="role-icon"><SolarIcon name="shieldCheck" size={18} /></span>
            <div><strong>{ROLE_LABEL[role]}</strong><code>{role}</code><p>{ROLE_DESCRIPTION[role]}</p></div>
          </article>
        ))}
      </div>
      <div className="collection role-matrix">
        <table className="data-table">
          <thead><tr><th>権限</th>{ROLES.map((role) => <th key={role}>{ROLE_LABEL[role]}</th>)}</tr></thead>
          <tbody>{permissions.map((permission) => (
            <tr key={permission.label}><td>{permission.label}</td>{permission.values.map((allowed, index) => (
              <td key={ROLES[index]} className={allowed ? "permission-on" : "permission-off"}>
                {allowed ? <SolarIcon name="check" size={16} /> : <SolarIcon name="minus" size={16} />}
                <span className="sr-only">{allowed ? "許可" : "不可"}</span>
              </td>
            ))}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="modal-note">ユーザーの作成・停止、ロールと追加権限の変更には「ユーザー管理」権限が必要です。Administrator に個別に付与できます。</p>
    </div>
  );
}
