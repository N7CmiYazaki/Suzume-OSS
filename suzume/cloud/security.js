import { Secret, TOTP } from "otpauth";
const utf = new TextEncoder();
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const encode = (v) => btoa(String.fromCharCode(...new Uint8Array(v)));
const decode = (v) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
export const token = () =>
  encode(bytes(32))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
export const digest = async (text) =>
  encode(await crypto.subtle.digest("SHA-256", utf.encode(text)));
export function check(ok, status = 400, message = "入力を確認してください。") {
  if (!ok)
    throw Response.json(
      {
        success: false,
        error: {
          code: "HTTP_" + status,
          message,
          request_id: crypto.randomUUID(),
        },
      },
      { status, headers: { "Cache-Control": "no-store" } },
    );
}
export function equal(a, b) {
  const x = utf.encode(a),
    y = utf.encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
}
export async function password(value, salt = token()) {
  check(typeof value === "string" && value.length >= 12 && value.length <= 256);
  const key = await crypto.subtle.importKey(
    "raw",
    utf.encode(value),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: 100000,
      salt: utf.encode(salt),
    },
    key,
    256,
  );
  return salt + "." + encode(bits);
}
export async function verify(value, stored) {
  return equal(await password(value, stored.split(".")[0]), stored);
}
async function cipher(env) {
  check(
    /^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY),
    503,
    "暗号鍵が未設定です。",
  );
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(env.ENCRYPTION_KEY.match(/../g), (x) => parseInt(x, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(env, value, context) {
  const iv = bytes(12);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: utf.encode(context) },
    await cipher(env),
    utf.encode(value),
  );
  return encode(iv) + "." + encode(data);
}
export async function open(env, value, context) {
  const [iv, data] = value.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv), additionalData: utf.encode(context) },
      await cipher(env),
      decode(data),
    ),
  );
}
export const otp = (email, secret) =>
  new TOTP({
    issuer: "Suzume",
    label: email,
    secret: secret ?? new Secret({ size: 20 }),
  });
