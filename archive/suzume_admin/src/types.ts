export type Role = "super_admin" | "admin" | "editor" | "viewer";
export type ScreenId = "overview" | "users" | "roles";

export interface User {
  id: string;
  email: string;
  role: Role;
  status: "active" | "disabled";
  totpEnabled: boolean;
  passwordHash?: string;
}

export interface AuthState {
  mode: "demo" | "api";
  email: string;
  role: Role;
  accessToken?: string;
  refreshToken?: string;
}

export interface Flash {
  id: string;
  kind: "success" | "error" | "warning" | "info";
  text: string;
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "スーパー管理者",
  admin: "管理者",
  editor: "編集者",
  viewer: "閲覧者",
};

export const ROLE_DESCRIPTION: Record<Role, string> = {
  super_admin: "ユーザー・ロール・環境を含むすべての設定を管理",
  admin: "ユーザー一覧とアプリケーション設定を管理",
  editor: "業務データの作成・編集・公開",
  viewer: "許可された範囲を閲覧",
};
