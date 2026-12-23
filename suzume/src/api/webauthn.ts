type PublicKeyOptions = Record<string, unknown>;

function fromBase64Url(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0)).buffer;
}

function toBase64Url(value: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(value)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodePublicKeyOptions(value: unknown): PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions {
  const options = { ...(value as PublicKeyOptions) };
  if (typeof options.challenge === "string") options.challenge = fromBase64Url(options.challenge);
  if (options.user) {
    const user = { ...(options.user as Record<string, unknown>) };
    if (typeof user.id === "string") user.id = fromBase64Url(user.id);
    options.user = user;
  }
  for (const key of ["allowCredentials", "excludeCredentials"] as const) {
    const credentials = options[key];
    if (Array.isArray(credentials)) {
      options[key] = credentials.map((credential) => ({
        ...(credential as Record<string, unknown>),
        id: fromBase64Url((credential as { id: string }).id),
      }));
    }
  }
  return options as unknown as PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions;
}

export function encodeCredential(credential: Credential): unknown {
  if (!(credential instanceof PublicKeyCredential)) {
    throw new Error("Passkey response is unavailable.");
  }
  const response = credential.response;
  const encodedResponse: Record<string, unknown> = {
    clientDataJSON: toBase64Url(response.clientDataJSON),
  };
  if (response instanceof AuthenticatorAttestationResponse) {
    encodedResponse.attestationObject = toBase64Url(response.attestationObject);
    encodedResponse.transports = response.getTransports();
  } else if (response instanceof AuthenticatorAssertionResponse) {
    encodedResponse.authenticatorData = toBase64Url(response.authenticatorData);
    encodedResponse.signature = toBase64Url(response.signature);
    encodedResponse.userHandle = response.userHandle ? toBase64Url(response.userHandle) : null;
  }
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    response: encodedResponse,
    clientExtensionResults: credential.getClientExtensionResults(),
  };
}

export async function createPasskey(publicKey: unknown): Promise<unknown> {
  const credential = await navigator.credentials.create({
    publicKey: decodePublicKeyOptions(publicKey) as PublicKeyCredentialCreationOptions,
  });
  if (!credential) throw new Error("Passkey registration was cancelled.");
  return encodeCredential(credential);
}

export async function authenticatePasskey(publicKey: unknown): Promise<unknown> {
  const credential = await navigator.credentials.get({
    publicKey: decodePublicKeyOptions(publicKey) as PublicKeyCredentialRequestOptions,
  });
  if (!credential) throw new Error("Passkey authentication was cancelled.");
  return encodeCredential(credential);
}
