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

export type Envelope_PasskeyChallengeResponse = {
  "data": {
    "challenge_id": string;
    "expires_in": number;
    "public_key": unknown;
  };
  "success": boolean;
};

export type Envelope_PasskeyResponse = {
  "data": {
    "created_at": string;
    "id": string;
    "last_used_at"?: string | null;
    "name": string;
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

export type Envelope_RecoveryApprovalResponse = {
  "data": {
    "expires_in": number;
    "recovery_token": string;
  };
  "success": boolean;
};

export type Envelope_RecoverySubmittedResponse = {
  "data": {
    "submitted": boolean;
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

export type Envelope_Vec_NotificationResponse = {
  "data": {
    "created_at": string;
    "id": string;
    "kind": string;
    "message": string;
    "read_at"?: string | null;
  }[];
  "success": boolean;
};

export type Envelope_Vec_PasskeyResponse = {
  "data": {
    "created_at": string;
    "id": string;
    "last_used_at"?: string | null;
    "name": string;
  }[];
  "success": boolean;
};

export type Envelope_Vec_RecoveryRequestResponse = {
  "data": {
    "completed_at"?: string | null;
    "created_at": string;
    "details": string;
    "email": string;
    "expires_at": string;
    "id": string;
    "identity_method"?: string | null;
    "status": string;
    "user_id": string;
    "verification_notes"?: string | null;
    "verified_at"?: string | null;
  }[];
  "success": boolean;
};

export type Envelope_Vec_SessionResponse = {
  "data": {
    "created_at": string;
    "device_name": string;
    "expires_at": string;
    "id": string;
    "is_current": boolean;
    "last_seen_at": string;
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

export type NotificationResponse = {
  "created_at": string;
  "id": string;
  "kind": string;
  "message": string;
  "read_at"?: string | null;
};

export type PasskeyAuthenticationFinishRequest = {
  "challenge_id": string;
  "credential": unknown;
};

export type PasskeyAuthenticationStartRequest = {
  "email": string;
};

export type PasskeyChallengeResponse = {
  "challenge_id": string;
  "expires_in": number;
  "public_key": unknown;
};

export type PasskeyRegistrationFinishRequest = {
  "challenge_id": string;
  "credential": unknown;
  "name": string;
};

export type PasskeyRegistrationStartRequest = {
  "name": string;
};

export type PasskeyResponse = {
  "created_at": string;
  "id": string;
  "last_used_at"?: string | null;
  "name": string;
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

export type RecoveryApprovalInput = {
  "identity_method": string;
  "identity_verified": boolean;
  "verification_notes": string;
};

export type RecoveryApprovalResponse = {
  "expires_in": number;
  "recovery_token": string;
};

export type RecoveryCompleteInput = {
  "new_password": string;
  "recovery_token": string;
};

export type RecoveryRejectionInput = {
  "reason": string;
};

export type RecoveryRequestInput = {
  "details": string;
  "email": string;
};

export type RecoveryRequestResponse = {
  "completed_at"?: string | null;
  "created_at": string;
  "details": string;
  "email": string;
  "expires_at": string;
  "id": string;
  "identity_method"?: string | null;
  "status": string;
  "user_id": string;
  "verification_notes"?: string | null;
  "verified_at"?: string | null;
};

export type RecoverySubmittedResponse = {
  "submitted": boolean;
};

export type RefreshRequest = {
  "refresh_token": string;
};

export type RevokedResponse = {
  "revoked": boolean;
};

export type SessionResponse = {
  "created_at": string;
  "device_name": string;
  "expires_at": string;
  "id": string;
  "is_current": boolean;
  "last_seen_at": string;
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
  confirm_2fa: { method: "POST"; path: "/api/v1/auth/2fa/confirm"; request: EnrollConfirmRequest; response: Envelope_TokenResponse; secure: false };
  enroll_2fa: { method: "POST"; path: "/api/v1/auth/2fa/enroll"; request: EnrollRequest; response: Envelope_EnrollResponse; secure: false };
  verify_2fa: { method: "POST"; path: "/api/v1/auth/2fa/verify"; request: TotpVerifyRequest; response: Envelope_TokenResponse; secure: false };
  login: { method: "POST"; path: "/api/v1/auth/login"; request: LoginRequest; response: Envelope_ChallengeResponse; secure: false };
  logout: { method: "POST"; path: "/api/v1/auth/logout"; request: LogoutRequest; response: Envelope_RevokedResponse; secure: false };
  logout_all: { method: "POST"; path: "/api/v1/auth/logout-all"; request: undefined; response: Envelope_RevokedResponse; secure: true };
  me: { method: "GET"; path: "/api/v1/auth/me"; request: undefined; response: Envelope_MeResponse; secure: true };
  list_notifications: { method: "GET"; path: "/api/v1/auth/notifications"; request: undefined; response: Envelope_Vec_NotificationResponse; secure: true };
  mark_notification_read: { method: "POST"; path: "/api/v1/auth/notifications/{id}/read"; request: undefined; response: Envelope_RevokedResponse; secure: true };
  list_passkeys: { method: "GET"; path: "/api/v1/auth/passkeys"; request: undefined; response: Envelope_Vec_PasskeyResponse; secure: true };
  finish_authentication: { method: "POST"; path: "/api/v1/auth/passkeys/authenticate/finish"; request: PasskeyAuthenticationFinishRequest; response: Envelope_TokenResponse; secure: false };
  start_authentication: { method: "POST"; path: "/api/v1/auth/passkeys/authenticate/start"; request: PasskeyAuthenticationStartRequest; response: Envelope_PasskeyChallengeResponse; secure: false };
  finish_registration: { method: "POST"; path: "/api/v1/auth/passkeys/register/finish"; request: PasskeyRegistrationFinishRequest; response: Envelope_PasskeyResponse; secure: true };
  start_registration: { method: "POST"; path: "/api/v1/auth/passkeys/register/start"; request: PasskeyRegistrationStartRequest; response: Envelope_PasskeyChallengeResponse; secure: true };
  delete_passkey: { method: "DELETE"; path: "/api/v1/auth/passkeys/{id}"; request: undefined; response: Envelope_RevokedResponse; secure: true };
  change_password: { method: "POST"; path: "/api/v1/auth/password"; request: PasswordChangeRequest; response: Envelope_PasswordChangeResponse; secure: true };
  complete_recovery: { method: "POST"; path: "/api/v1/auth/recovery/complete"; request: RecoveryCompleteInput; response: Envelope_RevokedResponse; secure: false };
  list_requests: { method: "GET"; path: "/api/v1/auth/recovery/requests"; request: undefined; response: Envelope_Vec_RecoveryRequestResponse; secure: true };
  request_recovery: { method: "POST"; path: "/api/v1/auth/recovery/requests"; request: RecoveryRequestInput; response: unknown; secure: false };
  approve_request: { method: "POST"; path: "/api/v1/auth/recovery/requests/{id}/approve"; request: RecoveryApprovalInput; response: Envelope_RecoveryApprovalResponse; secure: true };
  reject_request: { method: "POST"; path: "/api/v1/auth/recovery/requests/{id}/reject"; request: RecoveryRejectionInput; response: Envelope_RevokedResponse; secure: true };
  refresh: { method: "POST"; path: "/api/v1/auth/refresh"; request: RefreshRequest; response: Envelope_TokenResponse; secure: false };
  list_sessions: { method: "GET"; path: "/api/v1/auth/sessions"; request: undefined; response: Envelope_Vec_SessionResponse; secure: true };
  status: { method: "GET"; path: "/api/v1/auth/setup"; request: undefined; response: Envelope_SetupStatus; secure: false };
  initialize: { method: "POST"; path: "/api/v1/auth/setup"; request: SetupRequest; response: Envelope_SetupStatus; secure: false };
  list_users: { method: "GET"; path: "/api/v1/auth/users"; request: undefined; response: Envelope_Vec_MeResponse; secure: true };
  create_user: { method: "POST"; path: "/api/v1/auth/users"; request: CreateUserRequest; response: Envelope_MeResponse; secure: true };
  update_user: { method: "PUT"; path: "/api/v1/auth/users/{id}"; request: UpdateUserRequest; response: Envelope_MeResponse; secure: true };
  disable_user: { method: "POST"; path: "/api/v1/auth/users/{id}/disable"; request: undefined; response: Envelope_DisabledResponse; secure: true };
  health: { method: "GET"; path: "/health"; request: undefined; response: HealthResponse; secure: false };
  ready: { method: "GET"; path: "/ready"; request: undefined; response: HealthResponse; secure: false };
}
