import type { AuthState } from "./types";

export const activityTypes = {
  login: { label: "ログイン", group: "認証", result: "成功", icon: "login" },
  rolesViewed: { label: "ロールと権限を確認", group: "権限", result: "閲覧", icon: "shieldCheck" },
  userCreated: { label: "ユーザーを登録", group: "ユーザー管理", result: "完了", icon: "userPlus" },
  roleChanged: { label: "ロールを変更", group: "権限", result: "完了", icon: "shieldCheck" },
  permissionsChanged: { label: "追加権限を変更", group: "権限", result: "完了", icon: "keyRound" },
  userDisabled: { label: "ユーザーを無効化", group: "ユーザー管理", result: "完了", icon: "users" },
} as const;

export type ActivityType = keyof typeof activityTypes;

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  actor: string;
  time: number;
}

export function initialActivity(auth: AuthState, signedIn: boolean): ActivityEntry[] {
  const now = Date.now();
  const entries: ActivityEntry[] = signedIn
    ? [{ id: crypto.randomUUID(), type: "login", actor: auth.email, time: now }]
    : [];
  return entries;
}
