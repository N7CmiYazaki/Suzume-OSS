import type { Permission, Role, User } from "../types";
import type {
  ChallengeResponse,
  EnrollResponse,
  ErrorBody,
  MeResponse,
  NotificationResponse,
  PasskeyChallengeResponse,
  PasskeyResponse,
  RecoveryApprovalResponse,
  RecoveryRequestResponse,
  SessionResponse,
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
export type ApiUser = Omit<MeResponse, "role"> & { role: Role };

const env = (import.meta as unknown as { env: Record<string, string> }).env;
const API_URL = (env.VITE_API_URL ?? "").replace(/\/$/, "");

type ClientSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

type SessionHooks = {
  refreshed: (tokens: Tokens) => void;
  expired: (message: string) => void;
};

let clientSession: ClientSession | null = null;
let sessionHooks: SessionHooks | null = null;
let refreshPromise: Promise<ApiResult<Tokens>> | null = null;

async function rawRequest<T>(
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

function authFailure(error: ApiError): boolean {
  return error.code === "AUTH_REQUIRED"
    || error.code === "AUTH_TOKEN_INVALID"
    || error.code === "AUTH_SESSION_REVOKED"
    || error.code === "AUTH_ACCOUNT_DISABLED"
    || error.code === "AUTH_REFRESH_INVALID"
    || error.code === "AUTH_REFRESH_EXPIRED";
}

async function refreshClientSession(): Promise<ApiResult<Tokens>> {
  if (!clientSession) {
    return {
      ok: false,
      error: { code: "AUTH_REQUIRED", message: "ログインが必要です。", request_id: "local" },
    };
  }
  if (refreshPromise) return refreshPromise;
  const snapshot = clientSession;
  refreshPromise = (async () => {
    const result = await rawRequest<Tokens>(
      "POST",
      "/api/v1/auth/refresh",
      { refresh_token: snapshot.refreshToken },
    );
    if (!result.ok) {
      if (authFailure(result.error)) {
        clientSession = null;
        sessionHooks?.expired("セッションを更新できませんでした。もう一度ログインしてください。");
      }
      return result;
    }
    clientSession = {
      accessToken: result.data.access_token,
      refreshToken: result.data.refresh_token,
      expiresAt: Date.now() + result.data.expires_in * 1000,
    };
    sessionHooks?.refreshed(result.data);
    return result;
  })();
  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<ApiResult<T>> {
  const activeToken = token && clientSession && token !== clientSession.accessToken
    ? clientSession.accessToken
    : token;
  const result = await rawRequest<T>(method, path, body, activeToken);
  if (result.ok || !token || !authFailure(result.error) || !clientSession) return result;
  const refreshed = await refreshClientSession();
  if (!refreshed.ok) return refreshed as ApiResult<T>;
  return rawRequest<T>(method, path, body, refreshed.data.access_token);
}

export function configureClientSession(session: ClientSession | null, hooks: SessionHooks | null) {
  clientSession = session;
  sessionHooks = hooks;
}

export function refreshClientTokens() {
  return refreshClientSession();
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
    request<Tokens>("POST", "/api/v1/auth/2fa/confirm", { challenge_id: challengeId, code }),
  verify: (challengeId: string, code: string) =>
    request<Tokens>("POST", "/api/v1/auth/2fa/verify", { challenge_id: challengeId, code }),
  refresh: (refreshToken: string) =>
    rawRequest<Tokens>("POST", "/api/v1/auth/refresh", { refresh_token: refreshToken }),
  logout: (refreshToken: string) =>
    rawRequest<{ revoked: boolean }>("POST", "/api/v1/auth/logout", { refresh_token: refreshToken }),
  sessions: (token: string) =>
    request<SessionResponse[]>("GET", "/api/v1/auth/sessions", undefined, token),
  logoutAll: (token: string) =>
    request<{ revoked: boolean }>("POST", "/api/v1/auth/logout-all", undefined, token),
  passkeys: (token: string) =>
    request<PasskeyResponse[]>("GET", "/api/v1/auth/passkeys", undefined, token),
  startPasskeyRegistration: (name: string, token: string) =>
    request<PasskeyChallengeResponse>(
      "POST", "/api/v1/auth/passkeys/register/start", { name }, token,
    ),
  finishPasskeyRegistration: (challengeId: string, name: string, credential: unknown, token: string) =>
    request<PasskeyResponse>(
      "POST", "/api/v1/auth/passkeys/register/finish",
      { challenge_id: challengeId, name, credential }, token,
    ),
  deletePasskey: (id: string, token: string) =>
    request<{ revoked: boolean }>(
      "DELETE", `/api/v1/auth/passkeys/${encodeURIComponent(id)}`, undefined, token,
    ),
  startPasskeyAuthentication: (email: string) =>
    request<PasskeyChallengeResponse>(
      "POST", "/api/v1/auth/passkeys/authenticate/start", { email },
    ),
  finishPasskeyAuthentication: (challengeId: string, credential: unknown) =>
    request<Tokens>(
      "POST", "/api/v1/auth/passkeys/authenticate/finish",
      { challenge_id: challengeId, credential },
    ),
  notifications: (token: string) =>
    request<NotificationResponse[]>("GET", "/api/v1/auth/notifications", undefined, token),
  markNotificationRead: (id: string, token: string) =>
    request<{ revoked: boolean }>(
      "POST", `/api/v1/auth/notifications/${encodeURIComponent(id)}/read`, undefined, token,
    ),
  requestRecovery: (email: string, details: string) =>
    request<{ submitted: boolean }>(
      "POST", "/api/v1/auth/recovery/requests", { email, details },
    ),
  recoveryRequests: (token: string) =>
    request<RecoveryRequestResponse[]>("GET", "/api/v1/auth/recovery/requests", undefined, token),
  approveRecovery: (id: string, identityMethod: string, verificationNotes: string, token: string) =>
    request<RecoveryApprovalResponse>(
      "POST", `/api/v1/auth/recovery/requests/${encodeURIComponent(id)}/approve`,
      { identity_verified: true, identity_method: identityMethod, verification_notes: verificationNotes },
      token,
    ),
  rejectRecovery: (id: string, reason: string, token: string) =>
    request<{ revoked: boolean }>(
      "POST", `/api/v1/auth/recovery/requests/${encodeURIComponent(id)}/reject`,
      { reason }, token,
    ),
  completeRecovery: (recoveryToken: string, newPassword: string) =>
    request<{ revoked: boolean }>(
      "POST", "/api/v1/auth/recovery/complete",
      { recovery_token: recoveryToken, new_password: newPassword },
    ),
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

