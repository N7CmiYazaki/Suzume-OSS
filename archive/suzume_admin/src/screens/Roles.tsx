import { Check, Minus, ShieldCheck } from "lucide-react";
import { ROLE_DESCRIPTION, ROLE_LABEL, type Role } from "../types";

const roles: Role[] = ["super_admin", "admin", "editor", "viewer"];
const permissions = [
  { label: "自分のプロフィール / パスワード", values: [true, true, true, true] },
  { label: "業務データ閲覧", values: [true, true, true, true] },
  { label: "業務データ作成・編集", values: [true, true, true, false] },
  { label: "ユーザー一覧", values: [true, true, false, false] },
  { label: "ユーザー作成・停止", values: [true, false, false, false] },
  { label: "ロール変更・権限管理", values: [true, false, false, false] },
  { label: "システム設定", values: [true, true, false, false] },
];

export function RolesScreen() {
  return (
    <div className="screen">
      <div className="page-head">
        <div><p className="eyebrow">Access / Roles</p><h1>ロールと権限</h1>
          <p className="page-desc">UIだけでなくAPIでも同じ権限ポリシーを強制します。</p>
        </div>
      </div>
      <div className="role-card-grid">
        {roles.map((role) => (
          <article className="role-card" key={role}>
            <span className="role-icon"><ShieldCheck size={18} /></span>
            <div><strong>{ROLE_LABEL[role]}</strong><code>{role}</code><p>{ROLE_DESCRIPTION[role]}</p></div>
          </article>
        ))}
      </div>
      <div className="collection role-matrix">
        <table className="data-table">
          <thead><tr><th>権限</th>{roles.map((role) => <th key={role}>{ROLE_LABEL[role]}</th>)}</tr></thead>
          <tbody>{permissions.map((permission) => (
            <tr key={permission.label}><td>{permission.label}</td>{permission.values.map((allowed, index) => (
              <td key={roles[index]} className={allowed ? "permission-on" : "permission-off"}>
                {allowed ? <Check size={16} /> : <Minus size={16} />}
                <span className="sr-only">{allowed ? "許可" : "不可"}</span>
              </td>
            ))}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="modal-note">`super_admin` のみがユーザー作成、ロール変更、停止状態の変更を実行できます。`admin` はユーザー一覧を参照できます。</p>
    </div>
  );
}
