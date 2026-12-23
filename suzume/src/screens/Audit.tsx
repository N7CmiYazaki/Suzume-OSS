import { useState } from "react";
import { Button } from "@fluentui/react-components";
import {
  date,
  Pager,
  Pending,
  run,
  usePolicy,
  useRead,
  useWrite,
  type Page,
} from "../api/operations";
import { useStore } from "../store";

interface Event {
  id: string;
  user_id: string | null;
  actor: string | null;
  target_email: string | null;
  target: string | null;
  created_at: string;
  action: string;
  result: string;
  request_id: string;
  before_state: unknown;
  after_state: unknown;
}
function download(rows: Event[], csv: boolean) {
  const cell = (value: unknown) => {
    const raw = typeof value === "string" ? value : JSON.stringify(value);
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const headers = Object.keys(rows[0]) as (keyof Event)[];
  const data = csv
    ? "\ufeff" +
      [
        headers.join(","),
        ...rows.map((r) => headers.map((k) => cell(r[k])).join(",")),
      ].join("\r\n")
    : JSON.stringify(rows, null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([data], { type: csv ? "text/csv" : "application/json" }),
  );
  link.download = csv ? "audit.csv" : "audit.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Audit() {
  const { auth, flash } = useStore();
  const policy = usePolicy()!;
  const [filter, setFilter] = useState("");
  const [page, go] = useState(0);
  const [busy, setBusy] = useState(false);
  const path = (p: number) => "audit?page=" + p + "&" + filter;
  const log = useRead<Page<Event>>(path(page));
  const retention = useWrite();
  async function exportAll(csv: boolean) {
    setBusy(true);
    try {
      const rows = new Map<string, Event>();
      for (let p = 0; ; p++) {
        const data = await run<Page<Event>>(path(p), auth?.accessToken);
        data.rows.forEach((row) => rows.set(row.id, row));
        if (!data.more) break;
      }
      if (rows.size) download([...rows.values()], csv);
    } catch (e) {
      flash("error", String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="screen ops">
      <h1>監査ログ</h1>
      <form
        className="ops-row"
        onSubmit={(e) => {
          e.preventDefault();
          const query = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v)
              query.set(
                k,
                ["from", "until"].includes(k)
                  ? new Date(String(v)).toISOString()
                  : String(v),
              );
          });
          go(0);
          setFilter(query.toString());
        }}
      >
        {Object.entries({
          actor: "操作者",
          action: "操作",
          target: "対象",
          from: "開始（端末時刻）",
          until: "終了未満（端末時刻）",
        }).map(([k, label]) => (
          <label key={k}>
            {label}
            <br />
            <input
              name={k}
              type={["from", "until"].includes(k) ? "datetime-local" : "search"}
            />
          </label>
        ))}
        <Button type="submit" appearance="primary">
          検索
        </Button>
      </form>
      <Pending query={log} />
      {log.data && (
        <>
          {log.data.rows.length === 0 ? (
            <p role="status">該当する履歴はありません。</p>
          ) : (
            <>
              <div className="ops-row">
                検索結果を出力{" "}
                {["CSV", "JSON"].map((t) => (
                  <Button
                    disabled={busy}
                    key={t}
                    onClick={() => void exportAll(t === "CSV")}
                  >
                    {t}
                  </Button>
                ))}
              </div>
              <div className="table-scroll collection">
                <table className="data-table">
                  <thead>
                    <tr>
                      {[
                        "日時",
                        "操作者",
                        "操作",
                        "対象",
                        "結果",
                        "変更内容",
                      ].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {log.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{date(r.created_at)}</td>
                        <td>{r.actor ?? r.user_id ?? "—"}</td>
                        <td>{r.action}</td>
                        <td>
                          {r.target_email ?? r.target ?? r.user_id ?? "—"}
                        </td>
                        <td>{r.result}</td>
                        <td>
                          <details>
                            <summary>詳細</summary>リクエスト ID　{r.request_id}
                            {(r.before_state != null ||
                              r.after_state != null) && (
                              <>
                                <pre>
                                  変更前　
                                  {JSON.stringify(r.before_state, null, 2)}
                                </pre>
                                <pre>
                                  変更後　
                                  {JSON.stringify(r.after_state, null, 2)}
                                </pre>
                              </>
                            )}
                          </details>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <Pager page={page} more={log.data.more} go={go} />
        </>
      )}
      {policy.effective.includes("manage_users") && (
        <form
          className="ops-row"
          onSubmit={(e) => {
            e.preventDefault();
            const days = Number(new FormData(e.currentTarget).get("days"));
            if (
              !days ||
              confirm("保存期間を過ぎたログを直ちに削除します。続行しますか？")
            )
              retention.mutate(
                { path: "retention", method: "PUT", body: { days } },
                { onSuccess: () => flash("success", "保存期間を更新しました") },
              );
          }}
        >
          <label>
            保存期間（日、0 は無期限）{" "}
            <input
              required
              name="days"
              type="number"
              min={0}
              max={3650}
              defaultValue={policy.days ?? 0}
            />
          </label>
          <Button type="submit">保存</Button>
        </form>
      )}
    </div>
  );
}
