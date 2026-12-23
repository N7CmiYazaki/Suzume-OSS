import { Button } from "@fluentui/react-components";
import { useState } from "react";
import { usePolicy, useWrite } from "../api/operations";
import { useStore } from "../store";
const labels: Record<string, string> = {
  "users.read": "ユーザーの閲覧",
  "users.create": "ユーザーの招待",
  "users.update": "ユーザーの編集",
  "users.delete": "ユーザーの停止（論理削除）",
  "audit.read": "監査ログの閲覧・出力",
};
export function Matrix() {
  const policy = usePolicy()!;
  const { flash } = useStore();
  const [name, setName] = useState("");
  const [grants, setGrants] = useState<string[]>([]);
  const write = useWrite();
  const custom = policy.roles.slice(3);
  return (
    <div className="screen ops">
      <h1>ロールと権限</h1>
      <p>
        現在のロール　{policy.role}　／　実効権限　
        {policy.effective.join("、") || "なし"}
      </p>
      <div className="collection table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>権限</th>
              {policy.roles.map((r) => (
                <th key={r.name}>{r.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {policy.catalog.map((g) => (
              <tr key={g}>
                <th>{labels[g] ?? g}</th>
                {policy.roles.map((r) => (
                  <td key={r.name}>{r.grants.includes(g) ? "許可" : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Administrator
        に「ユーザー管理」を追加すると、ユーザー・ロール・監査ログ・保存期間を管理できます。委任された編集と停止の対象は
        viewer と editor です。
      </p>
      {policy.effective.includes("manage_users") && (
        <form
          className="ops-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              custom.some((r) => r.name === name) &&
              !confirm("このロールを持つ全ユーザーの権限を更新しますか？")
            )
              return;
            write.mutate(
              { path: "roles", method: "PUT", body: { name, grants } },
              { onSuccess: () => flash("success", "ロールを保存しました") },
            );
          }}
        >
          <h2>カスタムロール</h2>
          <div className="ops-row">
            <select
              aria-label="編集するロール"
              value={custom.find((r) => r.name === name)?.name ?? ""}
              onChange={(e) => {
                setName(e.target.value);
                setGrants(
                  custom.find((r) => r.name === e.target.value)?.grants ?? [],
                );
              }}
            >
              <option value="">新規作成</option>
              {custom.map((r) => (
                <option key={r.name}>{r.name}</option>
              ))}
            </select>
            <input
              aria-label="ロール名"
              placeholder="ロール名"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {policy.catalog.map((g) => (
            <label key={g}>
              <input
                type="checkbox"
                checked={grants.includes(g)}
                onChange={(e) =>
                  setGrants(
                    e.target.checked
                      ? [...grants, g]
                      : grants.filter((k) => k !== g),
                  )
                }
              />
              {labels[g] ?? g}
            </label>
          ))}
          <Button disabled={write.isPending} type="submit" appearance="primary">
            ロールを保存
          </Button>
        </form>
      )}
    </div>
  );
}
