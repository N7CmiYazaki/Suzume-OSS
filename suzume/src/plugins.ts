import type { ConsoleScreen } from "./App";
import { run } from "./api/operations";
import { useStore } from "./store";
export type Plugin = {
  id: string;
  screens: (ConsoleScreen & { permission?: string })[];
  settings?: ConsoleScreen;
  enabled?: boolean;
  activate?: () => void | (() => void);
};
const registry = new Map<string, Plugin>();
export function registerPlugin(plugin: Plugin) {
  if (!/^[a-z][a-z0-9-]*$/.test(plugin.id) || registry.has(plugin.id))
    throw Error("Invalid or duplicate plugin");
  registry.set(plugin.id, plugin);
}
export function plugins() {
  return [...registry.values()].filter((p) => p.enabled !== false);
}
export function usePluginApi(id: string) {
  const { auth } = useStore();
  return <T>(action: string, method = "GET", body?: unknown) => {
    if (
      !/^[a-z][a-z0-9-]*$/.test(action) ||
      !registry.get(id) ||
      !auth?.accessToken
    )
      throw Error("Invalid plugin request");
    return run<T>(
      "plugins/" + id + "/" + action,
      auth.accessToken,
      method,
      body,
    );
  };
}
