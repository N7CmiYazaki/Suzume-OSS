/* AUTO-GENERATED — 手動編集禁止 (仕様書 §17.2)
 * Source: api/openapi.json (utoipa / Rust API が正)
 * Regenerate: node scripts/gen-api-types.mjs */

export type LoginRequest = {
  "email": string;
  "password": string;
};

export type ChallengeResponse = {
  "challenge_id": string;
  "requires_2fa": boolean;
  "expires_in": number;
  "enrollment_required": boolean;
};

export type TotpVerifyRequest = {
  "challenge_id": string;
  "code": string;
};

export type EnrollRequest = {
  "challenge_id": string;
};

export type EnrollResponse = {
  "otpauth_uri": string;
  "secret_base32": string;
  "expires_in": number;
};

export type EnrollConfirmRequest = {
  "challenge_id": string;
  "code": string;
};

export type EnrollConfirmResponse = {
  "access_token": string;
  "refresh_token": string;
  "token_type": string;
  "expires_in": number;
  "recovery_codes": string[];
};

export type RecoveryRequest = {
  "challenge_id": string;
  "code": string;
};

export type TokenResponse = {
  "access_token": string;
  "refresh_token": string;
  "token_type": string;
  "expires_in": number;
};

export type RefreshRequest = {
  "refresh_token": string;
};

export type LogoutRequest = {
  "refresh_token": string;
};

export type PasswordChangeRequest = {
  "current_password": string;
  "new_password": string;
};

export type MeResponse = {
  "id": string;
  "email": string;
  "role": "super_admin" | "admin" | "editor" | "viewer";
  "totp_enabled": boolean;
  "is_active": boolean;
};

export type CreateUserRequest = {
  "email": string;
  "password": string;
  "role": "super_admin" | "admin" | "editor" | "viewer";
  "display_name"?: string;
  "author_title"?: string;
  "bio"?: string;
  "image_url"?: string;
  "image_alt"?: string;
};

/* アカウント形式化で追加 (BFF /api/v1/auth/users の一覧・更新) */
export type UserResponse = MeResponse & {
  "display_name": string;
  "author_title": string;
  "bio": string;
  "image_url": string;
  "image_alt": string;
  "locales": string[];
  "categories": string[];
  "status": string;
  "has_password": boolean;
};

export type UpdateUserRequest = {
  "role"?: "super_admin" | "admin" | "editor" | "viewer";
  "display_name"?: string;
  "author_title"?: string;
  "bio"?: string;
  "image_url"?: string;
  "image_alt"?: string;
  "locales"?: string[];
  "categories"?: string[];
};

export type ContentRequest = {
  "content": string;
};

export type RenderResponse = {
  "html": string;
  "sanitized": boolean;
  "sanitizer_version": string;
};

export type ValidationResponse = {
  "valid": boolean;
  "characters": number;
};

export type PreviewRequest = {
  "title"?: string | null;
  "content": string;
};

export type PreviewHeading = {
  "level": number;
  "text": string;
};

export type PreviewResponse = {
  "html": string;
  "sanitized": boolean;
  "sanitizer_version": string;
  "reading_minutes": number;
  "excerpt": string;
  "headings": PreviewHeading[];
};

export type ErrorBody = {
  "code": string;
  "message": string;
  "request_id": string;
};

export type ErrorEnvelope = {
  "success": false;
  "error": ErrorBody;
};

export type ChallengeEnvelope = {
  "success": boolean;
  "data": ChallengeResponse;
};

export type TokenEnvelope = {
  "success": boolean;
  "data": TokenResponse;
};

export type EnrollEnvelope = {
  "success": boolean;
  "data": EnrollResponse;
};

export type EnrollConfirmEnvelope = {
  "success": boolean;
  "data": EnrollConfirmResponse;
};

export type MeEnvelope = {
  "success": boolean;
  "data": MeResponse;
};

export type RenderEnvelope = {
  "success": boolean;
  "data": RenderResponse;
};

export type ValidationEnvelope = {
  "success": boolean;
  "data": ValidationResponse;
};

export type PreviewEnvelope = {
  "success": boolean;
  "data": PreviewResponse;
};

export interface ApiOperations {
  login: { method: "POST"; path: "/api/v1/auth/login"; request: LoginRequest; response: ChallengeEnvelope; secure: false };
  verify2fa: { method: "POST"; path: "/api/v1/auth/2fa/verify"; request: TotpVerifyRequest; response: TokenEnvelope; secure: false };
  enroll2fa: { method: "POST"; path: "/api/v1/auth/2fa/enroll"; request: EnrollRequest; response: EnrollEnvelope; secure: false };
  confirm2fa: { method: "POST"; path: "/api/v1/auth/2fa/confirm"; request: EnrollConfirmRequest; response: EnrollConfirmEnvelope; secure: false };
  recovery: { method: "POST"; path: "/api/v1/auth/2fa/recovery"; request: RecoveryRequest; response: TokenEnvelope; secure: false };
  refresh: { method: "POST"; path: "/api/v1/auth/refresh"; request: RefreshRequest; response: TokenEnvelope; secure: false };
  logout: { method: "POST"; path: "/api/v1/auth/logout"; request: LogoutRequest; response: unknown; secure: false };
  logoutAll: { method: "POST"; path: "/api/v1/auth/logout-all"; request: undefined; response: unknown; secure: true };
  me: { method: "GET"; path: "/api/v1/auth/me"; request: undefined; response: MeEnvelope; secure: true };
  changePassword: { method: "POST"; path: "/api/v1/auth/password"; request: PasswordChangeRequest; response: unknown; secure: true };
  createUser: { method: "POST"; path: "/api/v1/auth/users"; request: CreateUserRequest; response: MeEnvelope; secure: true };
  disableUser: { method: "POST"; path: "/api/v1/auth/users/{id}/disable"; request: undefined; response: unknown; secure: true };
  renderContent: { method: "POST"; path: "/api/v1/content/render"; request: ContentRequest; response: RenderEnvelope; secure: false };
  sanitizeContent: { method: "POST"; path: "/api/v1/content/sanitize"; request: ContentRequest; response: RenderEnvelope; secure: false };
  validateContent: { method: "POST"; path: "/api/v1/content/validate"; request: ContentRequest; response: ValidationEnvelope; secure: false };
  previewContent: { method: "POST"; path: "/api/v1/content/preview"; request: PreviewRequest; response: PreviewEnvelope; secure: false };
  health: { method: "GET"; path: "/health"; request: undefined; response: unknown; secure: false };
  ready: { method: "GET"; path: "/ready"; request: undefined; response: unknown; secure: false };
  openapi: { method: "GET"; path: "/openapi.json"; request: undefined; response: unknown; secure: false };
}
