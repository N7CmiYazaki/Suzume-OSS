import { useEffect, useState } from "react";
import { activityTypes } from "../activity";
import { api, toUser } from "../api/client";
import type { ConsoleScreen } from "../App";
import { useStore } from "../store";
import type { User } from "../types";
import { FluentIcon } from "./FluentIcon";
import { Modal } from "./ui";

export function ConsoleSearch({ screens, onClose, onNavigate }: {
  screens: readonly ConsoleScreen[];
  onClose: () => void;
  onNavigate: (route: string) => void;
}) {
  const { auth, canAdmin, activity, users } = useStore();
  const token = canAdmin && auth?.mode === "api" ? auth.accessToken : undefined;
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<{ token: string; users: User[] | null }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void api.listUsers(token).then((result) => {
      if (!cancelled) setRemote({ token, users: result.ok ? result.data.map(toUser) : null });
    });
    return () => { cancelled = true; };
  }, [token, retry]);

  const term = query.trim().toLowerCase();
  const matches = (value: string) => value.toLowerCase().includes(term);
  const accountSource = auth?.mode === "demo" ? users : remote?.token === token ? remote?.users : undefined;
  const accounts = term && canAdmin ? accountSource?.filter((user) => matches(user.email) || matches(user.id)).slice(0, 8) ?? [] : [];
  const settings = screens.filter((screen) => matches(screen.label) || (screen.id === "roles" && matches("設定 権限")));
  const events = term ? activity.filter((entry) => {
    const event = activityTypes[entry.type];
    return matches(`${event.label} ${event.group} ${event.result} ${entry.actor}`);
  }).slice(0, 8) : [];
  const searchRoute = (route: string, params: Record<string, string>) => `${route}?${new URLSearchParams(params)}`;

  return (
    <Modal title="横断検索" onClose={onClose}>
      <label className="collection-search global-search-input">
        <FluentIcon name="search" />
        <input type="search" aria-label="ユーザー、設定、操作履歴を検索" value={query}
          placeholder="ユーザー、設定、操作履歴を検索" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="search-results">
        {settings.length > 0 && <section><h3>画面と設定</h3><ul>{settings.map((screen) => (
          <li key={screen.id}><button onClick={() => onNavigate(screen.id)}>{screen.label}</button></li>
        ))}</ul></section>}
        {accounts.length > 0 && <section><h3>ユーザー</h3><ul>{accounts.map((user) => (
          <li key={user.id}><button onClick={() => onNavigate(searchRoute("users", { q: user.id, user: user.id }))}>{user.email}</button></li>
        ))}</ul></section>}
        {events.length > 0 && <section><h3>このタブの操作履歴</h3><ul>{events.map((entry) => (
          <li key={entry.id}><button onClick={() => onNavigate(searchRoute("overview", { activity: query.trim() }))}>
            {activityTypes[entry.type].label} · {entry.actor}
          </button></li>
        ))}</ul></section>}
      </div>
      {term && token && remote?.token !== token && <p role="status">ユーザーを取得中です。</p>}
      {term && token && remote?.token === token && remote.users === null && (
        <p role="status">ユーザーを取得できませんでした。 <button className="text-btn" onClick={() => {
          setRemote(undefined);
          setRetry((attempt) => attempt + 1);
        }}>再試行</button></p>
      )}
      {term && !settings.length && !accounts.length && !events.length && (!token || accountSource) && <p role="status">一致する結果がありません。</p>}
    </Modal>
  );
}
