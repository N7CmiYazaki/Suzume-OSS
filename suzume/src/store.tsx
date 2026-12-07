import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { AuthState, Flash, ScreenId, User } from "./types";
import { api, apiConfigured } from "./api/client";
import { uid } from "./util";

const STORAGE_PREFIX = "suzume.v1.";
const LEGACY_STORAGE_PREFIX = "suzume-admin.v1.";
const SESSION_KEY = "suzume.auth";
const demoUsers: User[] = [{
  id: "demo-owner",
  email: "admin@example.com",
  role: "administrator",
  permissions: ["manage_users"],
  status: "active",
  totpEnabled: false,
  passwordHash: "03c2d15d49f92b803ad20bac0779e0380b485561c3f479379d31d183e67b815c",
}];

function loadPersisted<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(STORAGE_PREFIX + key) ?? localStorage.getItem(LEGACY_STORAGE_PREFIX + key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function loadAuth(): AuthState | null {
  try {
    const value = sessionStorage.getItem(SESSION_KEY);
    return value ? JSON.parse(value) as AuthState : null;
  } catch {
    return null;
  }
}

function loadDemoUsers(): User[] {
  type StoredUser = Omit<User, "role" | "permissions"> & {
    role: User["role"] | "admin" | "super_admin";
    permissions?: User["permissions"];
  };
  return loadPersisted<StoredUser[]>("users", demoUsers).map((user) => {
    if (user.role === "super_admin") {
      return { ...user, role: "administrator", permissions: ["manage_users"] };
    }
    if (user.role === "admin") {
      return { ...user, role: "administrator", permissions: [] };
    }
    return { ...user, role: user.role, permissions: user.permissions ?? [] };
  });
}

interface Store {
  route: ScreenId;
  navigate: (screen: ScreenId) => void;
  auth: AuthState | null;
  setAuth: Dispatch<SetStateAction<AuthState | null>>;
  users: User[];
  setUsers: Dispatch<SetStateAction<User[]>>;
  theme: "light" | "dark";
  setTheme: Dispatch<SetStateAction<"light" | "dark">>;
  navDocked: boolean;
  setNavDocked: Dispatch<SetStateAction<boolean>>;
  canAdmin: boolean;
  canManageUsers: boolean;
  flashes: Flash[];
  flash: (kind: Flash["kind"], text: string) => void;
  dismissFlash: (id: string) => void;
}

const Context = createContext<Store>(null!);

export const useStore = () => useContext(Context);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<ScreenId>(() => {
    const value = window.location.hash.replace("#/", "");
    return value === "users" || value === "roles" ? value : "overview";
  });
  const [auth, setAuth] = useState<AuthState | null>(loadAuth);
  const [users, setUsers] = useState<User[]>(() => apiConfigured() ? [] : loadDemoUsers());
  const [theme, setTheme] = useState<"light" | "dark">(() => loadPersisted("theme", "light"));
  const [navDocked, setNavDocked] = useState(() => loadPersisted("navDocked", true));
  const [flashes, setFlashes] = useState<Flash[]>([]);

  useEffect(() => {
    if (auth) sessionStorage.setItem(SESSION_KEY, JSON.stringify(auth));
    else sessionStorage.removeItem(SESSION_KEY);
  }, [auth]);
  useEffect(() => {
    if (!apiConfigured()) localStorage.setItem(STORAGE_PREFIX + "users", JSON.stringify(users));
  }, [users]);
  const accessToken = auth?.mode === "api" ? auth.accessToken : undefined;
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    void api.me(accessToken).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        const { role, permissions } = result.data;
        setAuth((current) => current?.accessToken === accessToken ? { ...current, role, permissions } : current);
      }
    });
    return () => { cancelled = true; };
  }, [accessToken]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_PREFIX + "theme", JSON.stringify(theme));
  }, [theme]);
  useEffect(() => {
    localStorage.setItem(STORAGE_PREFIX + "navDocked", JSON.stringify(navDocked));
  }, [navDocked]);
  useEffect(() => {
    const onHash = () => {
      const value = window.location.hash.replace("#/", "");
      setRoute(value === "users" || value === "roles" ? value : "overview");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const flash = (kind: Flash["kind"], text: string) => {
    const id = uid("flash");
    setFlashes((items) => [...items.filter((item) => item.text !== text), { id, kind, text }].slice(-4));
    window.setTimeout(() => setFlashes((items) => items.filter((item) => item.id !== id)), 5000);
  };

  const value = useMemo<Store>(() => ({
    route,
    navigate: (screen) => {
      window.location.hash = `/${screen}`;
      setRoute(screen);
    },
    auth,
    setAuth,
    users,
    setUsers,
    theme,
    setTheme,
    navDocked,
    setNavDocked,
    canAdmin: auth?.role === "administrator",
    canManageUsers: auth?.role === "administrator" && auth.permissions.includes("manage_users"),
    flashes,
    flash,
    dismissFlash: (id) => setFlashes((items) => items.filter((item) => item.id !== id)),
  }), [auth, flashes, navDocked, route, theme, users]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
