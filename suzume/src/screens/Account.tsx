import { Button } from "@fluentui/react-components";
import { useState } from "react";
import {
  Pending,
  date,
  pref,
  useRead,
  useWrite,
  usePolicy,
} from "../api/operations";
import { useStore } from "../store";

export function Accept() {
  const { routeQuery, navigate, setAuth } = useStore();
  const accept = useWrite();
  return (
    <div className="login-screen">
      <form
        className="login-card ops-card"
        onSubmit={(e) => {
          e.preventDefault();
          const password = new FormData(e.currentTarget).get("password");
          accept.mutate(
            {
              path: "accept",
              body: {
                token: new URLSearchParams(routeQuery).get("token"),
                password,
              },
            },
            {
              onSuccess: () => {
                navigate("overview", true);
                setAuth(null);
              },
            },
          );
        }}
      >
        <h1>招待を受ける</h1>
        <p>
          パスワードを設定したら、ログインして認証アプリを登録してください。
        </p>
        <label>
          パスワード（12〜256文字）
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={256}
          />
        </label>
        {accept.error && <p role="alert">{accept.error.message}</p>}
        <Button type="submit" appearance="primary" disabled={accept.isPending}>
          設定してログイン画面へ
        </Button>
        <Button onClick={() => navigate("overview", true)}>戻る</Button>
      </form>
    </div>
  );
}
export function Account() {
  const { auth, setAuth, theme, setTheme, flash } = useStore();
  const policy = usePolicy();
  const history = useRead<
    { created_at: string; action: string; result: string }[]
  >("history", !!policy?.persistent);
  const change = useWrite();
  const key = (k: string) => pref(auth!.email, k);
  const get = (k: string) => localStorage.getItem(key(k));
  const [language, setLanguage] = useState(get("language") || "ja-JP");
  const [zone, setZone] = useState(
    get("zone") || Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  const [notify, setNotify] = useState(get("notify") !== "off");
  const zones = (
    Intl as typeof Intl & { supportedValuesOf: (k: string) => string[] }
  ).supportedValuesOf?.("timeZone") ?? ["Asia/Tokyo"];
  return (
    <div className="screen ops">
      <h1>マイプロフィール</h1>
      <p>
        {auth!.email}　／　{policy?.role ?? auth!.role}　／　二要素認証 登録済み
      </p>
      <section className="ops-card">
        <h2>この端末の表示と通知</h2>
        <div className="ops-row">
          <label>
            テーマ{" "}
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as typeof theme)}
            >
              <option value="light">ライト</option>
              <option value="dark">ダーク</option>
            </select>
          </label>
          <label>
            メニューと日時の表示言語{" "}
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                localStorage.setItem(key("language"), e.target.value);
                flash("success", "表示言語を更新しました");
              }}
            >
              <option value="ja-JP">日本語</option>
              <option value="en-US">English</option>
            </select>
          </label>
          <label>
            タイムゾーン{" "}
            <select
              value={zone}
              onChange={(e) => {
                setZone(e.target.value);
                localStorage.setItem(key("zone"), e.target.value);
              }}
            >
              {[...new Set(["UTC", zone, ...zones])].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={notify}
              onChange={(e) => {
                setNotify(e.target.checked);
                localStorage.setItem(
                  key("notify"),
                  e.target.checked ? "on" : "off",
                );
                flash("success", "通知設定を更新しました");
              }}
            />
            成功通知を履歴に残す
          </label>
        </div>
      </section>
      {["password", ...(policy?.persistent ? ["2fa/reset"] : [])].map(
        (path) => {
          const reset = path === "2fa/reset";
          return (
            <form
              className="ops-card"
              key={path}
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  reset &&
                  !confirm(
                    "すべてのセッションを終了し、認証アプリを再登録しますか？",
                  )
                )
                  return;
                change.mutate(
                  {
                    path,
                    body: Object.fromEntries(new FormData(e.currentTarget)),
                  },
                  { onSuccess: () => setAuth(null) },
                );
              }}
            >
              <h2>{reset ? "認証アプリの再登録" : "パスワード変更"}</h2>
              <p>
                変更後は全端末からログアウトします。
                {reset &&
                  "次回ログイン時に新しい認証アプリを登録してください。"}
              </p>
              <div className="ops-row">
                <label>
                  現在のパスワード{" "}
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    name={reset ? "password" : "current_password"}
                  />
                </label>
                {reset ? (
                  <label>
                    現在の TOTP{" "}
                    <input
                      required
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      name="code"
                    />
                  </label>
                ) : (
                  <label>
                    新しいパスワード{" "}
                    <input
                      required
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={256}
                      name="new_password"
                    />
                  </label>
                )}
                <Button type="submit" disabled={change.isPending}>
                  {reset ? "再登録に進む" : "変更"}
                </Button>
              </div>
            </form>
          );
        },
      )}
      {policy?.persistent && (
        <section className="ops-card">
          <h2>ログイン履歴（最新50件）</h2>
          <Pending query={history} />
          {history.data?.map((r, i) => (
            <p key={i}>
              {date(r.created_at)}　{r.action}　{r.result}
            </p>
          ))}
          {history.data?.length === 0 && <p>履歴はありません。</p>}
        </section>
      )}
    </div>
  );
}
