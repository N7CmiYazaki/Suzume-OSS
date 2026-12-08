import { useState } from "react";
import { activityTypes } from "../activity";
import { StatusBadge } from "../components/ui";
import { FluentIcon } from "../components/FluentIcon";
import { useStore } from "../store";

const date = new Intl.DateTimeFormat("ja-JP", { month: "2-digit", day: "2-digit" });
const time = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", hour12: false });
const groups = [...new Set(Object.values(activityTypes).map(({ group }) => group))];
const pageSize = 5;

export function ActivityPanel() {
  const { activity } = useStore();
  const [group, setGroup] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const filtered = activity.filter((event) => !group || activityTypes[event.type].group === group);
  const visible = filtered.slice(0, limit);

  return (
    <section className="dashboard-panel activity-panel" aria-labelledby="activity-title">
      <header className="dashboard-panel-head">
        <h2 id="activity-title"><FluentIcon name="history" />最近のアクティビティ</h2>
        <label className="activity-filter">
          <select aria-label="履歴の種類" value={group} onChange={(event) => {
            setGroup(event.target.value);
            setLimit(pageSize);
          }}>
            <option value="">すべての操作</option>
            {groups.map((item) => <option key={item}>{item}</option>)}
          </select>
          <FluentIcon name="chevronDown" />
        </label>
      </header>
      <table className="activity-table" aria-labelledby="activity-title">
        <thead><tr><th scope="col">操作<span className="inline-actor"> / 実行者</span></th><th scope="col" className="actor-column">実行者</th><th scope="col">日時</th><th scope="col">結果</th></tr></thead>
        <tbody>
          {visible.map((event) => {
            const { icon, label, result } = activityTypes[event.type];
            return (
              <tr key={event.id}>
                <td>
                  <div className="event-cell">
                    <span className="event-icon"><FluentIcon name={icon} /></span>
                    <div><strong>{label}</strong><small className="inline-actor">{event.actor}</small></div>
                  </div>
                </td>
                <td className="actor-column">{event.actor}</td>
                <td><time dateTime={new Date(event.time).toISOString()}>
                  <span>{date.format(event.time)}</span> {time.format(event.time)}
                </time>{event.sample && <small className="event-sample">サンプル</small>}</td>
                <td><StatusBadge tone={result === "成功" || result === "完了" ? "success" : "neutral"}>{result}</StatusBadge></td>
              </tr>
            );
          })}
          {!visible.length && <tr><td colSpan={4} className="activity-empty">表示する操作履歴はありません。</td></tr>}
        </tbody>
      </table>
      <footer className="activity-footer">
        <span>このタブの履歴</span>
        {filtered.length > limit
          ? <button className="text-btn" onClick={() => setLimit(limit + pageSize)}>さらに表示</button>
          : <span>{filtered.length} 件</span>}
      </footer>
    </section>
  );
}
