/* ============================================================
   Heroku Rust API クライアント (仕様書 §17 openapi-fetch 相当)
   型は src/generated/api-types.ts (OpenAPI由来) を使用。
   本番では Workers BFF 経由 (VITE_BFF_URL)。ブラウザは
   サービス秘密鍵を持たず、トークンは BFF が Cookie 管理する。
   ============================================================ */
import type { ApiBootstrap, ApiBylineRow, ApiMediaRow, ApiPost, ApiTermRow } from "./cms-map";
import type {
  ChallengeResponse, ContentRequest, CreateUserRequest, EnrollConfirmResponse,
  EnrollResponse, ErrorEnvelope, LoginRequest, MeResponse, PasswordChangeRequest,
  PreviewRequest, PreviewResponse, RecoveryRequest, RefreshRequest, RenderResponse,
  TokenResponse, TotpVerifyRequest, UpdateUserRequest, UserResponse, ValidationResponse,
} from "../generated/api-types";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ErrorEnvelope["error"] };

const BFF_URL: string = (import.meta as unknown as { env: Record<string, string> }).env?.VITE_BFF_URL ?? "";

/** BFF が発行する CSRF トークン (double-submit §4.7) */
let csrfToken: string | null = null;

/** BFF/API が設定されているか (未設定=デモモード) */
export const apiConfigured = (): boolean => BFF_URL.length > 0;

async function request<T>(method: string, path: string, body?: unknown, accessToken?: string): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (accessToken) headers.authorization = `Bearer ${accessToken}`;
    if (csrfToken && method !== "GET") headers["x-csrf-token"] = csrfToken;
    const res = await fetch(`${BFF_URL}${path}`, {
      method,
      headers,
      credentials: "include", // BFF の HttpOnly Cookie (§4.7)
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json || json.success === false) {
      const error = json?.error ?? { code: `HTTP_${res.status}`, message: "API request failed.", request_id: "unknown" };
      return { ok: false, error };
    }
    const data = (json.data ?? json) as T;
    if (data && typeof data === "object" && "csrf" in (data as Record<string, unknown>)) {
      csrfToken = String((data as Record<string, unknown>).csrf);
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: { code: "NETWORK_ERROR", message: "API に接続できません。デモモードで動作しています。", request_id: "local" } };
  }
}

export const api = {
  /* auth (§7.2) */
  login: (body: LoginRequest) => request<ChallengeResponse>("POST", "/api/v1/auth/login", body),
  verify2fa: (body: TotpVerifyRequest) => request<TokenResponse>("POST", "/api/v1/auth/2fa/verify", body),
  enroll2fa: (challengeId: string) => request<EnrollResponse>("POST", "/api/v1/auth/2fa/enroll", { challenge_id: challengeId }),
  confirm2fa: (challengeId: string, code: string) => request<EnrollConfirmResponse>("POST", "/api/v1/auth/2fa/confirm", { challenge_id: challengeId, code }),
  recovery: (body: RecoveryRequest) => request<TokenResponse>("POST", "/api/v1/auth/2fa/recovery", body),
  refresh: (body: RefreshRequest) => request<TokenResponse>("POST", "/api/v1/auth/refresh", body),
  logout: (refreshToken: string) => request<{ revoked: boolean }>("POST", "/api/v1/auth/logout", { refresh_token: refreshToken }),
  /* BFFモード用: Cookieセッションをサーバー側で失効させる */
  logoutSession: () => request<{ revoked: boolean }>("POST", "/api/v1/auth/logout", {}),
  logoutAll: (accessToken: string) => request<{ revoked: boolean }>("POST", "/api/v1/auth/logout-all", undefined, accessToken),
  me: (accessToken: string) => request<MeResponse>("GET", "/api/v1/auth/me", undefined, accessToken),
  changePassword: (body: PasswordChangeRequest, accessToken: string) => request<{ changed: boolean }>("POST", "/api/v1/auth/password", body, accessToken),
  createUser: (body: CreateUserRequest, accessToken: string) => request<UserResponse>("POST", "/api/v1/auth/users", body, accessToken),
  listUsers: (accessToken: string) => request<UserResponse[]>("GET", "/api/v1/auth/users", undefined, accessToken),
  updateUser: (id: string, body: UpdateUserRequest, accessToken: string) => request<UserResponse>("PUT", `/api/v1/auth/users/${encodeURIComponent(id)}`, body, accessToken),
  disableUser: (id: string, accessToken: string) => request<{ disabled: boolean }>("POST", `/api/v1/auth/users/${id}/disable`, undefined, accessToken),

  /* content (§7.3) — BFF がサービス間署名を付与 */
  render: (body: ContentRequest) => request<RenderResponse>("POST", "/api/v1/content/render", body),
  sanitize: (body: ContentRequest) => request<RenderResponse>("POST", "/api/v1/content/sanitize", body),
  validate: (body: ContentRequest) => request<ValidationResponse>("POST", "/api/v1/content/validate", body),
  preview: (body: PreviewRequest) => request<PreviewResponse>("POST", "/api/v1/content/preview", body),
};
/* ================= CMS (BFF /cms/*, workers/bff/openapi.json) ================= */

export const cms = {
  bootstrap: () => request<ApiBootstrap>("GET", "/cms/bootstrap"),
  createPost: (body: Record<string, unknown>) => request<ApiPost>("POST", "/cms/posts", body),
  updatePost: (id: string, body: Record<string, unknown>) => request<ApiPost>("PUT", `/cms/posts/${encodeURIComponent(id)}`, body),
  setPostStatus: (id: string, status: string) => request<ApiPost>("POST", `/cms/posts/${encodeURIComponent(id)}/status`, { status }),
  deletePost: (id: string) => request<{ id: string; status: string }>("DELETE", `/cms/posts/${encodeURIComponent(id)}`),
  createTerm: (body: Record<string, unknown>) => request<ApiTermRow>("POST", "/cms/terms", body),
  updateTerm: (id: string, body: Record<string, unknown>) => request<ApiTermRow>("PUT", `/cms/terms/${encodeURIComponent(id)}`, body),
  deleteTerm: (id: string) => request<{ id: string; deleted: boolean }>("DELETE", `/cms/terms/${encodeURIComponent(id)}`),
  createByline: (body: Record<string, unknown>) => request<ApiBylineRow>("POST", "/cms/bylines", body),
  updateByline: (id: string, body: Record<string, unknown>) => request<ApiBylineRow>("PUT", `/cms/bylines/${encodeURIComponent(id)}`, body),
  deleteByline: (id: string) => request<{ id: string; deleted: boolean }>("DELETE", `/cms/bylines/${encodeURIComponent(id)}`),
  createMedia: (body: Record<string, unknown>) => request<ApiMediaRow>("POST", "/cms/media", body),
  updateMedia: (id: string, body: Record<string, unknown>) => request<ApiMediaRow>("PUT", `/cms/media/${encodeURIComponent(id)}`, body),
  deleteMedia: (id: string) => request<{ id: string; deleted: boolean }>("DELETE", `/cms/media/${encodeURIComponent(id)}`),
  updateSiteConfig: (body: Record<string, unknown>) => request<Record<string, unknown>>("PUT", "/cms/site-config", body),
  publish: (note: string) => request<{ buildNo: number; articleCount: number; siteData: unknown }>("POST", "/cms/publish", { note }),
  rollback: (buildNo: number) => request<{ rolledBackTo: number; buildNo: number }>("POST", `/cms/builds/${buildNo}/rollback`, {}),
};
