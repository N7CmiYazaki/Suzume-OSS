/* AUTO-GENERATED — 手動編集禁止 (仕様書 §17.2)
 * Source: api/openapi.json (utoipa / Rust API が正)
 * Regenerate: node scripts/gen-api-types.mjs */

export type ChallengeResponse = {
  "challenge_id": string;
  "enrollment_required": boolean;
  "expires_in": number;
  "requires_2fa": boolean;
};

export type CreateUserRequest = {
  "email": string;
  "password": string;
  "role": string;
};

export type DisabledResponse = {
  "disabled": boolean;
};

export type EnrollConfirmRequest = {
  "challenge_id": string;
  "code": string;
};

export type EnrollConfirmResponse = (TokenResponse) & ({
  "recovery_codes": string[];
});

export type EnrollRequest = {
  "challenge_id": string;
};

export type EnrollResponse = {
  "expires_in": number;
  "otpauth_uri": string;
  "secret_base32": string;
};

export type Envelope_ChallengeResponse = {
  "data": {
    "challenge_id": string;
    "enrollment_required": boolean;
    "expires_in": number;
    "requires_2fa": boolean;
  };
  "success": boolean;
};

export type Envelope_DisabledResponse = {
  "data": {
    "disabled": boolean;
  };
  "success": boolean;
};

export type Envelope_EnrollConfirmResponse = {
  "data": (TokenResponse) & ({
    "recovery_codes": string[];
  });
  "success": boolean;
};

export type Envelope_EnrollResponse = {
  "data": {
    "expires_in": number;
    "otpauth_uri": string;
    "secret_base32": string;
  };
  "success": boolean;
};

export type Envelope_MeResponse = {
  "data": {
    "email": string;
    "id": string;
    "is_active": boolean;
    "permissions": Permission[];
    "role": string;
    "totp_enabled": boolean;
  };
  "success": boolean;
};

export type Envelope_PasswordChangeResponse = {
  "data": {
    "changed": boolean;
    "sessions_revoked": boolean;
  };
  "success": boolean;
};

export type Envelope_RevokedResponse = {
  "data": {
    "revoked": boolean;
  };
  "success": boolean;
};

export type Envelope_SetupStatus = {
  "data": {
    "enabled": boolean;
    "required": boolean;
  };
  "success": boolean;
};

export type Envelope_TokenResponse = {
  "data": {
    "access_token": string;
    "expires_in": number;
    "refresh_token": string;
    "token_type": string;
  };
  "success": boolean;
};

export type Envelope_Vec_MeResponse = {
  "data": {
    "email": string;
    "id": string;
    "is_active": boolean;
    "permissions": Permission[];
    "role": string;
    "totp_enabled": boolean;
  }[];
  "success": boolean;
};

export type ErrorBody = {
  "code": string;
  "message": string;
  "request_id": string;
};

export type ErrorEnvelope = {
  "error": ErrorBody;
  "success": boolean;
};

export type HealthResponse = {
  "status": string;
};

export type LoginRequest = {
  "email": string;
  "password": string;
};

export type LogoutRequest = {
  "refresh_token": string;
};

export type MeResponse = {
  "email": string;
  "id": string;
  "is_active": boolean;
  "permissions": Permission[];
  "role": string;
  "totp_enabled": boolean;
};

export type PasswordChangeRequest = {
  "current_password": string;
  "new_password": string;
};

export type PasswordChangeResponse = {
  "changed": boolean;
  "sessions_revoked": boolean;
};

export type Permission = "manage_users";

export type RecoveryRequest = {
  "challenge_id": string;
  "code": string;
};

export type RefreshRequest = {
  "refresh_token": string;
};

export type RevokedResponse = {
  "revoked": boolean;
};

export type SetupRequest = {
  "email": string;
  "password": string;
  "setup_key": string;
};

export type SetupStatus = {
  "enabled": boolean;
  "required": boolean;
};

export type TokenResponse = {
  "access_token": string;
  "expires_in": number;
  "refresh_token": string;
  "token_type": string;
};

export type TotpVerifyRequest = {
  "challenge_id": string;
  "code": string;
};

export type UpdateUserRequest = {
  "is_active"?: boolean | null;
  "permissions"?: Permission[] | null;
  "role"?: string | null;
};

export interface ApiOperations {
  confirm_2fa: { method: "POST"; path: "/api/v1/auth/2fa/confirm"; request: EnrollConfirmRequest; response: Envelope_EnrollConfirmResponse; secure: false };
  enroll_2fa: { method: "POST"; path: "/api/v1/auth/2fa/enroll"; request: EnrollRequest; response: Envelope_EnrollResponse; secure: false };
  recovery: { method: "POST"; path: "/api/v1/auth/2fa/recovery"; request: RecoveryRequest; response: Envelope_TokenResponse; secure: false };
  verify_2fa: { method: "POST"; path: "/api/v1/auth/2fa/verify"; request: TotpVerifyRequest; response: Envelope_TokenResponse; secure: false };
  login: { method: "POST"; path: "/api/v1/auth/login"; request: LoginRequest; response: Envelope_ChallengeResponse; secure: false };
  logout: { method: "POST"; path: "/api/v1/auth/logout"; request: LogoutRequest; response: Envelope_RevokedResponse; secure: false };
  logout_all: { method: "POST"; path: "/api/v1/auth/logout-all"; request: undefined; response: Envelope_RevokedResponse; secure: true };
  me: { method: "GET"; path: "/api/v1/auth/me"; request: undefined; response: Envelope_MeResponse; secure: true };
  change_password: { method: "POST"; path: "/api/v1/auth/password"; request: PasswordChangeRequest; response: Envelope_PasswordChangeResponse; secure: true };
  refresh: { method: "POST"; path: "/api/v1/auth/refresh"; request: RefreshRequest; response: Envelope_TokenResponse; secure: false };
  status: { method: "GET"; path: "/api/v1/auth/setup"; request: undefined; response: Envelope_SetupStatus; secure: false };
  initialize: { method: "POST"; path: "/api/v1/auth/setup"; request: SetupRequest; response: Envelope_SetupStatus; secure: false };
  list_users: { method: "GET"; path: "/api/v1/auth/users"; request: undefined; response: Envelope_Vec_MeResponse; secure: true };
  create_user: { method: "POST"; path: "/api/v1/auth/users"; request: CreateUserRequest; response: Envelope_MeResponse; secure: true };
  update_user: { method: "PUT"; path: "/api/v1/auth/users/{id}"; request: UpdateUserRequest; response: Envelope_MeResponse; secure: true };
  disable_user: { method: "POST"; path: "/api/v1/auth/users/{id}/disable"; request: undefined; response: Envelope_DisabledResponse; secure: true };
  health: { method: "GET"; path: "/health"; request: undefined; response: HealthResponse; secure: false };
  ready: { method: "GET"; path: "/ready"; request: undefined; response: HealthResponse; secure: false };
}
