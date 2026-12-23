import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useStore } from "../store";
import { request, toUser, type ApiUser } from "./client";
import { Button } from "@fluentui/react-components";

export interface Policy {
  persistent: boolean;
  role: string;
  effective: string[];
  roles: { name: string; grants: string[] }[];
  catalog: string[];
  days: number | null;
}
export interface Entry {
  id: string;
  email: string;
  role: string;
  effective: string[];
  is_active: boolean;
  totp_enabled: boolean;
  sessions: number;
  created_at: string;
  last_login: string | null;
}
export interface Page<T> {
  rows: T[];
  more: boolean;
}

export async function run<T>(
  path: string,
  token?: string,
  method = "GET",
  body?: unknown,
) {
  const response = await request<T>(
    method,
    "/api/v1/auth/" + path,
    body,
    token,
  );
  if (!response.ok) throw new Error(response.error.message);
  return response.data;
}
export function useRead<T>(path: string, enabled = true) {
  const token = useStore().auth?.accessToken;
  return useQuery({
    queryKey: [path],
    queryFn: () => run<T>(path, token),
    enabled: !!token && enabled,
    staleTime: 30000,
    retry: false,
  });
}
export function usePolicy() {
  return useRead<Policy>("console").data;
}
export function useWrite() {
  const { auth, flash } = useStore();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      path,
      body,
      method = "POST",
    }: {
      path: string;
      body?: unknown;
      method?: string;
    }) => run<{ link?: string }>(path, auth?.accessToken, method, body),
    onSuccess: () => client.invalidateQueries(),
    onError: (e) => flash("error", e.message),
  });
}
export function useDirectory(params: URLSearchParams, enabled = true) {
  const [search, setSearch] = useState(params.get("q") ?? "");
  const q = params.get("q") ?? "";
  useEffect(() => {
    const timer = setTimeout(() => setSearch(q), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const copy = new URLSearchParams(params);
  copy.delete("user");
  copy.sort();
  const result = useRead<Page<Entry>>(
    "directory?" + copy,
    enabled && search === q,
  );
  return result;
}
export function Pending({
  query,
}: {
  query: { error: Error | null; isPending: boolean; refetch: () => unknown };
}) {
  if (query.error)
    return (
      <p role="alert">
        {query.error.message}{" "}
        <Button onClick={() => void query.refetch()}>再試行</Button>
      </p>
    );
  return query.isPending ? <p role="status">読み込み中…</p> : null;
}
export function Pager({
  page,
  more,
  go,
}: {
  page: number;
  more: boolean;
  go: (p: number) => void;
}) {
  return (
    <div className="ops-row">
      <Button disabled={!page} onClick={() => go(page - 1)}>
        前へ
      </Button>
      {page + 1} ページ
      <Button disabled={!more} onClick={() => go(page + 1)}>
        次へ
      </Button>
    </div>
  );
}
export function pref(email: string, key: string) {
  return "suzume." + email + "." + key;
}
export function date(value?: string | null) {
  if (!value) return "—";
  const auth = JSON.parse(sessionStorage.getItem("suzume.auth") || "{}");
  const get = (key: string) =>
    localStorage.getItem(pref(auth.email, key)) || undefined;
  return new Date(value).toLocaleString(get("language") || "ja-JP", {
    timeZone: get("zone"),
  });
}

// The in-memory development API retains the original list contract.
export function useDevelopmentUsers(enabled: boolean) {
  const { setUsers } = useStore();
  const query = useRead<ApiUser[]>("users", enabled);
  useEffect(() => {
    if (query.data && enabled) setUsers(query.data.map(toUser));
  }, [query.data, enabled, setUsers]);
  return query;
}
