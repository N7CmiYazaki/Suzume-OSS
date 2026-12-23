import type { Permission } from "./generated/api-types";

export type { Permission };
export const ROLES = ["administrator", "editor", "viewer"] as const;
export type Role = typeof ROLES[number];

export const PERMISSION_LABEL: Record<Permission, string> = {
  manage_users: "ユーザー管理",
};

export interface User {
  id: string;
  email: string;
  role: Role;
  permissions: Permission[];
  status: "active" | "disabled";
  totpEnabled: boolean;
}

export type AuthState = {
  email: string;
  role: Role;
  permissions: Permission[];
} & (
  | { mode: "api"; accessToken: string; refreshToken: string; accessTokenExpiresAt: number }
  | { mode: "demo"; accessToken?: never; refreshToken?: never; accessTokenExpiresAt?: never }
);

export interface Flash {
  id: string;
  kind: "success" | "error" | "warning" | "info";
  text: string;
}

export const ROLE_LABEL: Record<Role, string> = {
  administrator: "Administrator",
  editor: "編集者",
  viewer: "閲覧者",
};

export const ROLE_DESCRIPTION: Record<Role, string> = {
  administrator: "ユーザー一覧を参照し、付与された権限に応じて操作できます",
  editor: "連携アプリでの編集用ロール",
  viewer: "許可された範囲を閲覧",
};
