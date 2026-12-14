import type { Permission, Role, User } from "../types";
import type {
  ChallengeResponse,
  EnrollConfirmResponse,
  EnrollResponse,
  ErrorBody,
  MeResponse,
  TokenResponse,
  SetupStatus,
} from "../generated/api-types";

export type ApiError = ErrorBody;
export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

export type Challenge = ChallengeResponse;
export type Tokens = TokenResponse;
export type Enrollment = EnrollResponse;
export type ConfirmEnrollment = EnrollConfirmResponse;
export type ApiUser = Omit<MeResponse, "role"> & { role: Role };

const env = (import.meta as unknown as { env: Record<string, string> }).env;
const API_URL = (env.VITE_API_URL ?? "").replace(/\/$/, "");

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<ApiResult<T>> {
  // Public Pages must never send demo inputs or session data to a backend.
  if (import.meta.env.VITE_PUBLIC_DEMO === "true") {
    return { ok: false, error: { code: "DEMO", message: "公開デモでは API を使用できません。", request_id: "local" } };
  }
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      cache: "no-store",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json || json.success === false) {
      return {
        ok: false,
        error: json?.error ?? {
          code: `HTTP_${response.status}`,
          message: "API request failed.",
          request_id: "unknown",
        },
      };
    }
    return { ok: true, data: (json.data ?? json) as T };
  } catch {
    return {
      ok: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Suzume API に接続できません。",
        request_id: "local",
      },
    };
  }
}

export const api = {
  setupStatus: () => request<SetupStatus>("GET", "/api/v1/auth/setup"),
  setup: (email: string, password: string, setup_key: string) =>
    request<SetupStatus>("POST", "/api/v1/auth/setup", { email, password, setup_key }),
  login: (email: string, password: string) =>
    request<Challenge>("POST", "/api/v1/auth/login", { email, password }),
  enroll: (challengeId: string) =>
    request<Enrollment>("POST", "/api/v1/auth/2fa/enroll", { challenge_id: challengeId }),
  confirm: (challengeId: string, code: string) =>
    request<ConfirmEnrollment>("POST", "/api/v1/auth/2fa/confirm", { challenge_id: challengeId, code }),
  verify: (challengeId: string, code: string) =>
    request<Tokens>("POST", "/api/v1/auth/2fa/verify", { challenge_id: challengeId, code }),
  recover: (challengeId: string, code: string) =>
    request<Tokens>("POST", "/api/v1/auth/2fa/recovery", { challenge_id: challengeId, code }),
  refresh: (refreshToken: string) =>
    request<Tokens>("POST", "/api/v1/auth/refresh", { refresh_token: refreshToken }),
  logout: (refreshToken: string) =>
    request<{ revoked: boolean }>("POST", "/api/v1/auth/logout", { refresh_token: refreshToken }),
  me: (token: string) =>
    request<ApiUser>("GET", "/api/v1/auth/me", undefined, token),
  changePassword: (currentPassword: string, newPassword: string, token: string) =>
    request<{ changed: boolean; sessions_revoked: boolean }>(
      "POST", "/api/v1/auth/password",
      { current_password: currentPassword, new_password: newPassword }, token,
    ),
  listUsers: (token: string) =>
    request<ApiUser[]>("GET", "/api/v1/auth/users", undefined, token),
  createUser: (user: { email: string; password: string; role: Role }, token: string) =>
    request<ApiUser>("POST", "/api/v1/auth/users", user, token),
  updateUser: (id: string, patch: { role?: Role; permissions?: Permission[]; is_active?: boolean }, token: string) =>
    request<ApiUser>("PUT", `/api/v1/auth/users/${encodeURIComponent(id)}`, patch, token),
  disableUser: (id: string, token: string) =>
    request<{ disabled: boolean }>(
      "POST", `/api/v1/auth/users/${encodeURIComponent(id)}/disable`, undefined, token,
    ),
};

export function toUser(user: ApiUser): User {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    permissions: user.permissions,
    status: user.is_active ? "active" : "disabled",
    totpEnabled: user.totp_enabled,
  };
}

