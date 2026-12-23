import { RecoveryPanel } from "./Users";
import { Button } from "@fluentui/react-components";
import { useState } from "react";
import { Modal } from "../components/ui";
import { useStore } from "../store";
import {
  useDirectory,
  usePolicy,
  useRead,
  useWrite,
  date,
  Pager,
  Pending,
  type Entry,
} from "../api/operations";

type Invite = { id: string; email: string; role: string; expires_at: string };
export function Invitations() {
  const invitations = useRead<Invite[]>("invitations");
  const send = useWrite();
  const [link, setLink] = useState("");
  function invite(body: unknown) {
    send.mutate(
      { path: "invitations", body },
      {
        onSuccess: (r) =>
          setLink(
            r.link ? location.href.split("#")[0] + r.link : "送信しました",
          ),
      },
    );
  }
  return (
    <section className="ops-card">
      <h2>ユーザーを招待</h2>
      <p>リンクは24時間有効です。パスワードは招待された本人が設定します。</p>
      <form
        className="ops-row"
        onSubmit={(e) => {
          e.preventDefault();
          invite(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <input
          required
          type="email"
          name="email"
          aria-label="招待先"
          placeholder="name@example.com"
        />
        <select name="role" aria-label="初期ロール">
          <option value="viewer">閲覧者</option>
          <option value="editor">編集者</option>
        </select>
        <Button type="submit" appearance="primary" disabled={send.isPending}>
          招待を送信
        </Button>
      </form>
      {link && (
        <p role="status">
          {link.startsWith("http") ? "開発用リンク（メール未送信） " : ""}
          {link} <Button onClick={() => setLink("")}>閉じる</Button>
        </p>
      )}
      <Pending query={invitations} />
      {invitations.data?.map((i) => (
        <div className="ops-row" key={i.id}>
          {i.email} · {i.role} ·{" "}
          {Date.parse(i.expires_at) > Date.now() ? "招待中" : "期限切れ"}（
          {date(i.expires_at)}）
          <Button disabled={send.isPending} onClick={() => invite(i)}>
            再送信
          </Button>
          <Button
            disabled={send.isPending}
            onClick={() => {
              setLink("");
              send.mutate({ path: "invitations/" + i.id, method: "DELETE" });
            }}
          >
            取り消し
          </Button>
        </div>
      ))}
    </section>
  );
}
function Detail({ user: u, close }: { user: Entry; close: () => void }) {
  const policy = usePolicy()!;
  const write = useWrite();
  const { auth } = useStore();
  const manager = policy.effective.includes("manage_users");
  const can = (key: string) =>
    auth?.email !== u.email &&
    policy.effective.includes("users." + key) &&
    (manager || ["editor", "viewer"].includes(u.role));
  function save(body: object) {
    write.mutate(
      { path: "directory/" + u.id, method: "PUT", body },
      { onSuccess: close },
    );
  }
  return (
    <Modal title="ユーザーの詳細" variant="drawer" onClose={close}>
      <strong>{u.email}</strong>
      <p>{u.id}</p>
      <p>登録日　{date(u.created_at)}</p>
      <p>最終ログイン　{date(u.last_login)}</p>
      <p>アクティブセッション　{u.sessions}</p>
      <p>TOTP　{u.totp_enabled ? "登録済み" : "未登録"}</p>
      <p>実効権限　{(u.is_active && u.effective.join("、")) || "なし"}</p>
      <div className="ops-row">
        <label>
          ロール{" "}
          <select
            value={u.role}
            disabled={!can("update") || write.isPending}
            onChange={(e) => save({ role: e.target.value })}
          >
            {policy.roles
              .filter(
                (r) => manager || ["viewer", "editor", u.role].includes(r.name),
              )
              .map((r) => (
                <option key={r.name}>{r.name}</option>
              ))}
          </select>
        </label>
        {u.role === "administrator" && manager && (
          <label>
            <input
              type="checkbox"
              checked={u.effective.includes("manage_users")}
              disabled={!can("update") || write.isPending}
              onChange={(e) => save({ manager: e.target.checked })}
            />
            ユーザー管理
          </label>
        )}
        {can(u.is_active ? "delete" : "update") && (
          <Button
            disabled={write.isPending}
            onClick={() => {
              if (
                !u.is_active ||
                confirm("このユーザーを停止し、セッションを失効させますか？")
              )
                save({ active: !u.is_active });
            }}
          >
            {u.is_active ? "利用停止" : "再有効化"}
          </Button>
        )}
      </div>
      {write.error && <p role="alert">{write.error.message}</p>}
    </Modal>
  );
}
export function Directory() {
  const policy = usePolicy()!;
  const { navigate, routeQuery } = useStore();
  const params = new URLSearchParams(routeQuery);
  const read = policy.effective.includes("users.read");
  const query = useDirectory(params, read);
  const page = Number(params.get("page") || 0);
  const selected = query.data?.rows.find((u) => u.id === params.get("user"));
  function filter(k: string, v: string) {
    if (k !== "page" && k !== "user") params.delete("page");
    if (v) params.set(k, v);
    else params.delete(k);
    navigate("users?" + params, true);
  }
  return (
    <div className="screen ops">
      <h1>ユーザー管理</h1>
      {import.meta.env.VITE_WORKERS !== "true" && <RecoveryPanel/>}
      {policy.effective.includes("users.create") && <Invitations />}
      {read && (
        <>
          <div className="ops-row">
            <input
              type="search"
              aria-label="ユーザーを検索"
              placeholder="メールアドレスまたは ID"
              value={params.get("q") || ""}
              onChange={(e) => filter("q", e.target.value)}
            />
            {Object.entries({
              role: {
                "": "全ロール",
                ...Object.fromEntries(
                  policy.roles.map((r) => [r.name, r.name]),
                ),
              },
              status: { "": "全状態", active: "有効", disabled: "停止中" },
              totp: { "": "全 TOTP", missing: "未登録", enrolled: "登録済み" },
              sort: {
                "": "メール昇順",
                desc: "メール降順",
                recent: "最終ログイン順",
                role: "ロール順",
              },
            }).map(([k, options]) => (
              <select
                key={k}
                aria-label={k}
                value={params.get(k) || ""}
                onChange={(e) => filter(k, e.target.value)}
              >
                {Object.entries(options).map(([id, v]) => (
                  <option key={id} value={id}>
                    {v}
                  </option>
                ))}
              </select>
            ))}
            <Button onClick={() => navigate("users")}>解除</Button>
          </div>
          <Pending query={query} />
          {query.data && (
            <>
              <div className="collection table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      {[
                        "メールアドレス",
                        "ロール",
                        "状態",
                        "最終ログイン",
                        "セッション",
                        "TOTP",
                      ].map((t) => (
                        <th key={t}>{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {query.data.rows.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <button
                            className="user-detail-link"
                            onClick={() => filter("user", u.id)}
                          >
                            {u.email}
                          </button>
                        </td>
                        <td>{u.role}</td>
                        <td>{u.is_active ? "有効" : "停止中"}</td>
                        <td>{date(u.last_login)}</td>
                        <td>{u.sessions}</td>
                        <td>{u.totp_enabled ? "登録済み" : "未登録"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!query.data.rows.length && (
                  <p role="status">一致するユーザーはいません。</p>
                )}
              </div>
              <Pager
                page={page}
                more={query.data.more}
                go={(p) => filter("page", String(p))}
              />
            </>
          )}
          {selected && (
            <Detail user={selected} close={() => filter("user", "")} />
          )}
        </>
      )}
    </div>
  );
}
