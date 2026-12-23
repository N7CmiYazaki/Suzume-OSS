import { date, pref } from "../api/operations";
import { useState } from "react";
import { useStore } from "../store";
export interface Summary {
  storage?: string;
  active: number;
  admins: number;
  total: number;
  enrolled: number;
  sessions: number;
  last: string | null;
  trend: { day: string; ok: number; failed: number }[];
}
export function Metrics({ data }: { data: Summary }) {
  const key = pref(useStore().auth!.email, "hidden");
  const [hidden, set] = useState(
    (localStorage.getItem(key) || "").split(",").filter(Boolean),
  );
  const max = Math.max(1, ...data.trend.flatMap((d) => [d.ok, d.failed]));
  const widgets = {
    稼働状況: <span>API・{data.storage ?? "PostgreSQL"} 正常（集計取得時）</span>,
    セッション: <span>アクティブセッション　{data.sessions}</span>,
    最終ログイン: <span>最終ログイン　{date(data.last)}</span>,
    認証推移: (
      <>
        <h2>認証推移（7日間）</h2>
        <p>成功 ／ 失敗　パスワードまたは二要素認証の失敗を含みます。</p>
        <div className="trend">
          {data.trend.map((d) => (
            <div key={d.day}>
              <span>
                {d.ok} / {d.failed}
              </span>
              <span>
                <i style={{ height: (d.ok * 90) / max }} />
                <i style={{ height: (d.failed * 90) / max }} />
              </span>
              {d.day.slice(5)}
            </div>
          ))}
        </div>
      </>
    ),
  };
  return (
    <div className="ops-card">
      <details>
        <summary>表示項目の設定</summary>
        <div className="ops-row">
          {Object.keys(widgets).map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!hidden.includes(k)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? hidden.filter((x) => x !== k)
                    : [...hidden, k];
                  localStorage.setItem(key, next.join(","));
                  set(next);
                }}
              />
              {k}
            </label>
          ))}
        </div>
      </details>
      {Object.entries(widgets).map(([k, v]) =>
        hidden.includes(k) ? null : (
          <div style={{ width: "100%" }} key={k}>
            {v}
          </div>
        ),
      )}
    </div>
  );
}
