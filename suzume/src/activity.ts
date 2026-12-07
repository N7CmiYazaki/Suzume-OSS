import type { AuthState } from "./types";

export const activityTypes = {
  login: { label: "ログイン", group: "認証", result: "成功", icon: "login" },
  rolesViewed: { label: "ロールと権限を確認", group: "権限", result: "閲覧", icon: "shieldCheck" },
  userCreated: { label: "ユーザーを登録", group: "ユーザー管理", result: "完了", icon: "userPlus" },
  roleChanged: { label: "ロールを変更", group: "権限", result: "完了", icon: "shieldCheck" },
  permissionsChanged: { label: "追加権限を変更", group: "権限", result: "完了", icon: "keyRound" },
  userDisabled: { label: "ユーザーを無効化", group: "ユーザー管理", result: "完了", icon: "users" },
  passwordReset: { label: "パスワードを再設定", group: "認証", result: "完了", icon: "keyRound" },
  demoStarted: { label: "デモ環境を初期化", group: "システム", result: "完了", icon: "layoutDashboard" },
} as const;

export type ActivityType = keyof typeof activityTypes;

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  actor: string;
  time: number;
  sample?: boolean;
}

export function initialActivity(auth: AuthState, signedIn: boolean): ActivityEntry[] {
  const now = Date.now();
  const entries: ActivityEntry[] = signedIn
    ? [{ id: crypto.randomUUID(), type: "login", actor: auth.email, time: now }]
    : [];
  if (auth.mode === "demo" && auth.role === "administrator") {
    const samples = [
      { type: "rolesViewed", actor: "admin@example.com", minutes: 8 },
      { type: "userCreated", actor: "システム", minutes: 12 },
      { type: "demoStarted", actor: "システム", minutes: 13 },
    ] as const;
    for (const { type, actor, minutes } of samples) {
      entries.push({ id: type, type, actor, time: now - minutes * 60_000, sample: true });
    }
  }
  return entries;
}
