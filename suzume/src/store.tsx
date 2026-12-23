import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { AuthState, Flash, User } from "./types";
import { api } from "./api/client";
import { initialActivity, type ActivityEntry, type ActivityType } from "./activity";
import { uid } from "./util";

const STORAGE_PREFIX = "suzume.v1.";
const LEGACY_STORAGE_PREFIX = "suzume-admin.v1.";
const SESSION_KEY = "suzume.auth";
const publicDemo = import.meta.env.VITE_PUBLIC_DEMO === "true";
const demoAdmin: User = {
  id: "demo-admin", email: "admin@example.com", role: "administrator",
  permissions: ["manage_users"], status: "active", totpEnabled: true,
};

function loadPersisted<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(STORAGE_PREFIX + key) ?? localStorage.getItem(LEGACY_STORAGE_PREFIX + key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

type ConsoleSession = AuthState & { sessionId: string; activity: ActivityEntry[]; notifications?: Flash[] };

function loadAuth(): ConsoleSession | null {
  if (publicDemo) {
    const { email, role, permissions } = demoAdmin;
    const auth: AuthState = { mode: "demo", email, role, permissions };
    return { ...auth, sessionId: uid("session"), activity: initialActivity(auth, true) };
  }
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    if (!value) return null;
    const session = JSON.parse(value) as ConsoleSession;
    if (session.mode !== "api" || !session.accessToken || !session.refreshToken) return null;
    return {
      ...session,
      sessionId: session.sessionId ?? uid("session"),
      activity: session.activity ?? initialActivity(session, false),
    };
  } catch {
    return null;
  }
}

function readRoute(): string {
  return window.location.hash.match(/^#\/([a-z][a-z0-9-]*(?:\?.*)?)$/)?.[1] ?? "overview";
}

interface Store {
  route: string;
  routeQuery: string;
  navigate: (screen: string, replace?: boolean) => void;
  auth: AuthState | null;
  setAuth: Dispatch<SetStateAction<AuthState | null>>;
  activity: ActivityEntry[];
  recordActivity: (type: ActivityType) => void;
  users: User[];
  setUsers: Dispatch<SetStateAction<User[]>>;
  theme: "light" | "dark";
  setTheme: Dispatch<SetStateAction<"light" | "dark">>;
  navDocked: boolean;
  setNavDocked: Dispatch<SetStateAction<boolean>>;
  canAdmin: boolean;
  canManageUsers: boolean;
  flashes: Flash[];
  notifications: Flash[];
  flash: (kind: Flash["kind"], text: string) => void;
  dismissFlash: (id: string) => void;
}

const Context = createContext<Store>(null!);

export const useStore = () => useContext(Context);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState(readRoute);
  const [route, routeQuery = ""] = location.split("?");
  const [auth, setSession] = useState(loadAuth);
  const [checking, setChecking] = useState(auth?.mode === "api");
  const [users, setUsers] = useState<User[]>(() => publicDemo ? [demoAdmin] : []);
  const [theme, setTheme] = useState<"light" | "dark">(() => loadPersisted("theme", "light"));
  const [navDocked, setNavDocked] = useState(() => loadPersisted("navDocked", true));
  const [flashes, setFlashes] = useState<(Flash & { sessionId?: string })[]>([]);

  useEffect(() => {
    if (auth?.mode !== "api" || !checking) return;
    let cancelled = false;
    void api.me(auth.accessToken).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        const { email, role, permissions } = result.data;
        setSession({ ...auth, email, role, permissions });
      } else setSession(null);
      setChecking(false);
    });
    return () => { cancelled = true; };
  }, [auth, checking]);
  useEffect(() => {
    if (publicDemo) return;
    if (auth) sessionStorage.setItem(SESSION_KEY, JSON.stringify(auth));
    else sessionStorage.removeItem(SESSION_KEY);
  }, [auth]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_PREFIX + "theme", JSON.stringify(theme));
  }, [theme]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + "navDocked", JSON.stringify(navDocked));
  }, [navDocked]);
  useEffect(() => {
    const onHash = () => setLocation(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const flash = (kind: Flash["kind"], text: string) => {
    const id = uid("flash");
    const item = { id, kind, text, sessionId: auth?.sessionId };
    setFlashes((items) => [...items.filter((entry) => entry.text !== text), item].slice(-4));
    setSession((session) => {
      if (!session || session.sessionId !== item.sessionId) return session;
      if(kind==="success" && localStorage.getItem("suzume."+session.email+".notify")==="off")return session;
      const notifications = (session.notifications ?? []).filter((entry) => entry.text !== text);
      return { ...session, notifications: [{ id, kind, text }, ...notifications].slice(0, 20) };
    });
    window.setTimeout(() => setFlashes((items) => items.filter((item) => item.id !== id)), 5000);
  };

  // Keep the activity feed in the same tab and session as its signed-in account.
  const actor = auth?.email;
  const sessionId = auth?.sessionId;
  const recordActivity = useCallback((type: ActivityType) => {
    if (!actor || !sessionId) return;
    const entry = { id: uid("event"), type, actor, time: Date.now() };
    setSession((session) => {
      if (session?.sessionId !== sessionId) return session;
      return { ...session, activity: [entry, ...session.activity].slice(0, 30) };
    });
  }, [actor, sessionId]);

  const setAuth = useCallback<Store["setAuth"]>((update) => {
    setUsers([]);
    setSession((current) => {
      const next = typeof update === "function" ? update(current) : update;
      if (!next) return null;
      if (typeof update === "function" && current?.email === next.email && current.mode === next.mode) {
        return { ...next, sessionId: current.sessionId, activity: current.activity, notifications: current.notifications };
      }
      return { ...next, sessionId: uid("session"), activity: initialActivity(next, true) };
    });
  }, []);

  const value = useMemo<Store>(() => ({
    route,
    routeQuery,
    navigate: (screen, replace) => {
      if (replace) window.history.replaceState(null, "", `#/${screen}`);
      else window.location.hash = `/${screen}`;
      setLocation(readRoute());
    },
    auth,
    setAuth,
    activity: auth?.activity ?? [],
    recordActivity,
    users,
    setUsers,
    theme,
    setTheme,
    navDocked,
    setNavDocked,
    canAdmin: auth?.role === "administrator",
    canManageUsers: auth?.role === "administrator" && auth.permissions.includes("manage_users"),
    flashes: flashes.filter((item) => item.sessionId === auth?.sessionId),
    notifications: auth?.notifications ?? [],
    flash,
    dismissFlash: (id) => setFlashes((items) => items.filter((item) => item.id !== id)),
  }), [auth, flashes, navDocked, route, routeQuery, recordActivity, setAuth, theme, users]);

  if (checking) return <div className="login-screen" role="status">セッションを確認中…</div>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
