/* ============================================================
   Cloudflare Workers BFF (仕様書 §4.7 / §5)
   Browser ↔ Workers: HttpOnly/Secure/SameSite=Strict Cookie + CSRF
   認証は BFF ネイティブ実装 (ゲート6' Workers完結方式):
   旧 Heroku Rust API の認証契約 (§4 / api/openapi.json) を TS で再実装し、
   ユーザーは D1 (cms_users)、チャレンジ/セッション/レート制限は KV に置く。
   コンソール (Heroku) とは /api/v1/* の API 契約でのみ連携する。
   ============================================================ */

export interface Env {
  API_BASE: string;               // 旧 Heroku API origin (ゲート6' 以降は未使用)
  SERVICE_AUTH_SECRET: string;    // 旧サービス間認証 (ゲート6' 以降は未使用)
  TOTP_ENCRYPTION_KEY?: string;   // 64桁hex = AES-256-GCM 鍵 (TOTP秘密の暗号化)
  INTEGRATION_TOKEN?: string;     // 外部連携用サービストークン (Notion同期等。未設定なら連携認証は無効)
  SESSIONS: KVNamespace;          // セッション/チャレンジ/レート制限
  DB: D1Database;                 // kotobuki-cms (記事データ + ユーザー)
  ACCESS_TTL?: string;
}

const SESSION_COOKIE = "kb_session";
const CSRF_COOKIE = "kb_csrf";
const SESSION_TTL = 60 * 60 * 24 * 7;
const CHALLENGE_TTL_SECONDS = 300;
const PENDING_TOTP_SECONDS = 600;
const RECOVERY_CODE_COUNT = 8;
const TOTP_ISSUER = "Kotobuki";
const SANITIZER_VERSION = "1";

interface SessionData {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number;
  csrf: string;
  email: string;
  role: string;
  userId: string;
}

/* ---------- 汎用ヘルパー ---------- */
const textEnc = new TextEncoder();
function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function b64Encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64Decode(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function sha256Hex(value: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", textEnc.encode(value));
  return bytesToHex(new Uint8Array(d));
}
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
const TOKEN_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function randomToken(len: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return [...bytes].map((b) => TOKEN_CHARSET[b % TOKEN_CHARSET.length]).join("");
}

/* ---------- Cookie / レスポンス (§4.7) ---------- */
function sessionCookie(value: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
function csrfCookie(value: string): string {
  return `${CSRF_COOKIE}=${value}; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL}`;
}
function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  const match = header.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}
function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...extraHeaders } });
}
function error(code: string, message: string, status: number): Response {
  return json({ success: false, error: { code, message, request_id: crypto.randomUUID() } }, status);
}
const errInvalidCredentials = () => error("AUTH_INVALID_CREDENTIALS", "Authentication failed.", 401);
const errRateLimited = () => error("RATE_LIMITED", "Too many requests. Try again later.", 429);

async function loadSession(env: Env, request: Request): Promise<{ id: string; data: SessionData } | null> {
  const id = readCookie(request, SESSION_COOKIE);
  if (!id) return null;
  const raw = await env.SESSIONS.get(`session:${id}`);
  if (!raw) return null;
  return { id, data: JSON.parse(raw) as SessionData };
}

/** セッションは KV の TTL が失効管理を担うため、追加の更新は不要 */
async function ensureAccess(_env: Env, _id: string, data: SessionData): Promise<SessionData | null> {
  return data;
}

/* ---------- レート制限 (KV 固定ウィンドウ, §5.3) ---------- */
async function rateOk(env: Env, key: string, limit: number, windowSec: number): Promise<boolean> {
  const k = `rl:${key}`;
  const nowSec = Math.floor(Date.now() / 1000);
  let count = 0;
  let start = nowSec;
  const raw = await env.SESSIONS.get(k);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { c: number; t: number };
      if (nowSec - parsed.t < windowSec) { count = parsed.c; start = parsed.t; }
    } catch { /* ignore */ }
  }
  if (count >= limit) return false;
  const remaining = Math.max(1, windowSec - (nowSec - start));
  await env.SESSIONS.put(k, JSON.stringify({ c: count + 1, t: start }), { expirationTtl: Math.max(60, remaining) }); // KV の最小TTLは60秒
  return true;
}

/* ---------- パスワード (PBKDF2-SHA256, WebCrypto) ---------- */
const PBKDF2_ITERATIONS = 100_000; // Workers WebCrypto の上限
async function pbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", textEnc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256,
  );
  return new Uint8Array(bits);
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${b64Encode(salt)}$${b64Encode(hash)}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  const expected = b64Decode(parts[3]);
  const actual = await pbkdf2(password, b64Decode(parts[2]), iterations);
  return timingSafeEqual(actual, expected);
}

/* ---------- TOTP 秘密の暗号化 (AES-256-GCM, 先頭1バイト=鍵バージョン) ---------- */
async function totpAesKey(env: Env): Promise<CryptoKey> {
  const raw = hexToBytes(env.TOTP_ENCRYPTION_KEY ?? "");
  if (raw.length !== 32) throw new Error("TOTP_ENCRYPTION_KEY is not configured.");
  return crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptSecret(env: Env, plain: Uint8Array): Promise<string> {
  const key = await totpAesKey(env);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce as BufferSource }, key, plain as BufferSource));
  const out = new Uint8Array(1 + nonce.length + ct.length);
  out[0] = 1;
  out.set(nonce, 1);
  out.set(ct, 1 + nonce.length);
  return b64Encode(out);
}
async function decryptSecret(env: Env, stored: string): Promise<Uint8Array> {
  const key = await totpAesKey(env);
  const data = b64Decode(stored);
  const nonce = data.slice(1, 13);
  const ct = data.slice(13);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce as BufferSource }, key, ct as BufferSource);
  return new Uint8Array(plain);
}

/* ---------- Base32 (RFC 4648) ---------- */
const B32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32_ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(s: string): Uint8Array {
  const clean = s.replace(/=+$/, "").toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return new Uint8Array(out);
}

/* ---------- TOTP (RFC 6238: SHA-1 / 6桁 / 30秒 / 前後1ステップ) ---------- */
async function totpCode(secret: Uint8Array, counter: number): Promise<string> {
  const msg = new Uint8Array(8);
  const view = new DataView(msg.buffer);
  view.setUint32(4, counter >>> 0);
  view.setUint32(0, Math.floor(counter / 0x1_0000_0000));
  const key = await crypto.subtle.importKey("raw", secret as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg as BufferSource));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary = ((sig[offset] & 0x7f) << 24) | ((sig[offset + 1] & 0xff) << 16) | ((sig[offset + 2] & 0xff) << 8) | (sig[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, "0");
}
async function totpCheck(secret: Uint8Array, code: string): Promise<boolean> {
  if (!/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(Date.now() / 1000 / 30);
  for (const delta of [-1, 0, 1]) {
    if (await totpCode(secret, counter + delta) === code) return true;
  }
  return false;
}

/* ---------- リカバリーコード (XXXX-XXXX, §4.5) ---------- */
const RECOVERY_CHARSET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...bytes].map((b) => RECOVERY_CHARSET[b % RECOVERY_CHARSET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/* ============================================================
   コンテンツ処理 (§6.6): Markdown レンダリング + サニタイズ
   旧 Rust 実装 (pulldown-cmark + ammonia) の許可リストを再現する。
   ============================================================ */

function escapeHtmlText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(s: string): string {
  return escapeHtmlText(s).replace(/"/g, "&quot;");
}
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/* ---------- インライン Markdown ---------- */
function renderInline(text: string): string {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      if (end > i) { out += `<code>${escapeHtmlText(text.slice(i + 1, end))}</code>`; i = end + 1; continue; }
    }
    if (ch === "!" && text[i + 1] === "[") {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/.exec(text.slice(i));
      if (m) {
        out += `<img src="${escapeAttr(m[2])}" alt="${escapeAttr(m[1])}"${m[3] ? ` title="${escapeAttr(m[3])}"` : ""}>`;
        i += m[0].length; continue;
      }
    }
    if (ch === "[") {
      const m = /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/.exec(text.slice(i));
      if (m) {
        out += `<a href="${escapeAttr(m[2])}"${m[3] ? ` title="${escapeAttr(m[3])}"` : ""}>${renderInline(m[1])}</a>`;
        i += m[0].length; continue;
      }
    }
    if (ch === "<") {
      const auto = /^<((?:https?|mailto):[^>\s]+)>/i.exec(text.slice(i));
      if (auto) { out += `<a href="${escapeAttr(auto[1])}">${escapeHtmlText(auto[1])}</a>`; i += auto[0].length; continue; }
      const tag = /^<\/?[a-zA-Z][^>]*>/.exec(text.slice(i));
      if (tag) { out += tag[0]; i += tag[0].length; continue; }
      out += "&lt;"; i++; continue;
    }
    const strong = /^\*\*([^*]+)\*\*/.exec(text.slice(i)) || /^__([^_]+)__/.exec(text.slice(i));
    if (strong) { out += `<strong>${renderInline(strong[1])}</strong>`; i += strong[0].length; continue; }
    const del = /^~~([^~]+)~~/.exec(text.slice(i));
    if (del) { out += `<del>${renderInline(del[1])}</del>`; i += del[0].length; continue; }
    const em = /^\*([^*]+)\*/.exec(text.slice(i)) || /^_([^_]+)_/.exec(text.slice(i));
    if (em) { out += `<em>${renderInline(em[1])}</em>`; i += em[0].length; continue; }
    if (ch === "&") { out += "&amp;"; i++; continue; }
    if (ch === ">") { out += "&gt;"; i++; continue; }
    out += ch; i++;
  }
  return out;
}

/* ---------- ブロック Markdown ---------- */
function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  const isBlank = (s: string) => s.trim() === "";
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }
    const fence = /^```(\S*)\s*$/.exec(line);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
      i++;
      const cls = fence[1] ? ` class="language-${escapeAttr(fence[1])}"` : "";
      out.push(`<pre><code${cls}>${escapeHtmlText(buf.join("\n"))}\n</code></pre>`);
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
      i++; continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const splitRow = (s: string) => s.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const header = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes("|")) { rows.push(splitRow(lines[i])); i++; }
      const thead = `<thead><tr>${header.map((c) => `<th>${renderInline(c)}</th>`).join("")}</tr></thead>`;
      const tbody = `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`).join("")}</tbody>`;
      out.push(`<table>${thead}${tbody}</table>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^>\s?/, "")); i++; }
      out.push(`<blockquote>${renderMarkdown(buf.join("\n"))}</blockquote>`);
      continue;
    }
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        let item = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, "").replace(/^\[( |x|X)\]\s+/, "");
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
          item += " " + lines[i].trim(); i++;
        }
        items.push(`<li>${renderInline(item)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    const buf: string[] = [line];
    i++;
    while (i < lines.length && !isBlank(lines[i])
      && !/^(#{1,6})\s/.test(lines[i]) && !/^```/.test(lines[i]) && !/^>\s?/.test(lines[i])
      && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i])) { buf.push(lines[i]); i++; }
    out.push(`<p>${renderInline(buf.join("\n"))}</p>`);
  }
  return out.join("\n");
}

/* ---------- サニタイザ (ammonia 許可リスト再現) ---------- */
const ALLOWED_TAGS = new Set(["h1", "h2", "h3", "h4", "p", "br", "hr", "strong", "em", "del", "ul", "ol", "li", "blockquote", "pre", "code", "a", "img", "table", "thead", "tbody", "tr", "th", "td"]);
const VOID_TAGS = new Set(["br", "hr", "img"]);
const DROP_CONTENT_TAGS = new Set(["script", "style", "iframe", "object", "embed", "form", "textarea", "title", "noscript", "template", "svg", "math", "link", "meta", "base", "frame", "frameset"]);
const ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "title"]),
  img: new Set(["src", "alt", "title", "width", "height"]),
  code: new Set(["class"]),
  pre: new Set(["class"]),
  th: new Set(["colspan", "rowspan"]),
  td: new Set(["colspan", "rowspan"]),
};
function urlAllowed(rawValue: string): boolean {
  const value = decodeEntities(rawValue).replace(/[\s\u0000-\u0020]+/g, "");
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value);
  if (!scheme) return true;
  const s = scheme[1].toLowerCase();
  return s === "https" || s === "mailto";
}
function sanitizeHtml(input: string): string {
  let out = "";
  const stack: string[] = [];
  let i = 0;
  const n = input.length;
  let dropUntil: string | null = null;
  while (i < n) {
    const lt = input.indexOf("<", i);
    if (lt < 0) {
      if (!dropUntil) out += escapeHtmlText(decodeEntities(input.slice(i)));
      break;
    }
    if (lt > i && !dropUntil) out += escapeHtmlText(decodeEntities(input.slice(i, lt)));
    if (input.startsWith("<!--", lt)) {
      const end = input.indexOf("-->", lt + 4);
      i = end < 0 ? n : end + 3;
      continue;
    }
    if (input.startsWith("<!", lt) || input.startsWith("<?", lt)) {
      const end = input.indexOf(">", lt + 2);
      i = end < 0 ? n : end + 1;
      continue;
    }
    const tagMatch = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^<>]*?)?)(\/?)>/.exec(input.slice(lt));
    if (!tagMatch) {
      if (!dropUntil) out += "&lt;";
      i = lt + 1;
      continue;
    }
    const [whole, closeSlash, rawName, attrText, selfClose] = tagMatch;
    const name = rawName.toLowerCase();
    i = lt + whole.length;
    if (dropUntil) {
      if (closeSlash && name === dropUntil) dropUntil = null;
      continue;
    }
    if (closeSlash) {
      if (ALLOWED_TAGS.has(name) && !VOID_TAGS.has(name)) {
        const idx = stack.lastIndexOf(name);
        if (idx >= 0) {
          while (stack.length > idx) out += `</${stack.pop()}>`;
        }
      }
      continue;
    }
    if (DROP_CONTENT_TAGS.has(name)) {
      if (!selfClose) dropUntil = name;
      continue;
    }
    if (!ALLOWED_TAGS.has(name)) continue;
    const allowedAttrs = ALLOWED_ATTRS[name];
    const attrs: Array<[string, string]> = [];
    const attrRe = /([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrText)) !== null) {
      const attrName = am[1].toLowerCase();
      const attrValue = am[2] ?? am[3] ?? am[4] ?? "";
      if (!allowedAttrs || !allowedAttrs.has(attrName)) continue;
      if ((attrName === "href" || attrName === "src") && !urlAllowed(attrValue)) continue;
      attrs.push([attrName, decodeEntities(attrValue)]);
    }
    if (name === "a") attrs.push(["rel", "noopener noreferrer"]);
    const attrStr = attrs.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
    out += `<${name}${attrStr}>`;
    if (!VOID_TAGS.has(name) && !selfClose) stack.push(name);
    if (selfClose && !VOID_TAGS.has(name)) out += `</${name}>`;
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/* ---------- コンテンツ API データ ---------- */
function validateContent(content: unknown): Response | null {
  if (typeof content !== "string" || content.length < 1 || [...content].length > 100_000) {
    return error("CONTENT_VALIDATION_FAILED", "Content must not be empty and must be at most 100,000 characters.", 422);
  }
  if (textEnc.encode(content).length > 400_000) {
    return error("CONTENT_VALIDATION_FAILED", "Content exceeds the maximum allowed size.", 422);
  }
  return null;
}
function renderContentData(content: string): { html: string; sanitized: boolean; sanitizer_version: string } {
  return { html: sanitizeHtml(renderMarkdown(content)), sanitized: true, sanitizer_version: SANITIZER_VERSION };
}
function plainTextOf(mdFragment: string): string {
  return mdFragment
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_~`]+/g, "")
    .trim();
}
function previewContentData(content: string): Record<string, unknown> {
  const headings: Array<{ level: number; text: string }> = [];
  let firstParagraph = "";
  let plainChars = 0;
  let inFence = false;
  for (const line of content.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) { plainChars += line.length; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const text = plainTextOf(h[2]);
      headings.push({ level: h[1].length, text });
      plainChars += text.length;
      continue;
    }
    const text = plainTextOf(line.replace(/^>\s?/, "").replace(/^\s*([-*+]|\d+\.)\s+/, ""));
    plainChars += text.length;
    if (!firstParagraph && text && !line.includes("|")) firstParagraph = text;
  }
  const rendered = renderContentData(content);
  return {
    ...rendered,
    reading_minutes: Math.max(1, Math.ceil(plainChars / 350)),
    excerpt: [...firstParagraph].slice(0, 120).join(""),
    headings,
  };
}

/* ============================================================
   認証データ層 (D1 cms_users) と /api/v1/* ハンドラ
   旧 Rust API (api/src/auth.rs) の契約・エラーコード・レート制限を再現。
   ============================================================ */

interface UserRow {
  id: string; email: string; display_name: string | null; role: string;
  author_title: string | null; bio: string | null;
  image_url: string | null; image_alt: string | null;
  locales: string | null; categories: string | null; status: string;
  password_hash: string | null; totp_secret: string | null;
  totp_pending: string | null; totp_pending_expires: string | null;
  recovery_codes: string | null;
}

async function userByEmail(env: Env, email: string): Promise<UserRow | null> {
  return env.DB.prepare("SELECT * FROM cms_users WHERE email = ?").bind(email).first<UserRow>();
}
async function userById(env: Env, id: string): Promise<UserRow | null> {
  return env.DB.prepare("SELECT * FROM cms_users WHERE id = ?").bind(id).first<UserRow>();
}
function meResponse(u: UserRow): Record<string, unknown> {
  return { id: u.id, email: u.email, role: u.role, totp_enabled: !!u.totp_secret, is_active: u.status === "active" };
}
function userResponse(u: UserRow): Record<string, unknown> {
  return {
    ...meResponse(u),
    display_name: u.display_name ?? "", author_title: u.author_title ?? "",
    bio: u.bio ?? "", image_url: u.image_url ?? "", image_alt: u.image_alt ?? "",
    locales: parseJson<string[]>(u.locales, []), categories: parseJson<string[]>(u.categories, []),
    status: u.status, has_password: !!u.password_hash,
  };
}

/* 著者プロフィールは bylines テーブルへミラーする (ブログ生成系は従来通り bylines を読む)。
   著者の正は cms_users 側で、ミラーはユーザー作成/更新に追随して自動生成される。 */
async function syncAuthorMirror(env: Env, u: UserRow): Promise<void> {
  const name = (u.display_name ?? "").trim();
  if (!name) return;
  await env.DB.prepare(
    "INSERT INTO bylines (id, name, role, bio, image_url, image_alt) VALUES (?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(id) DO UPDATE SET name = excluded.name, role = excluded.role, bio = excluded.bio, " +
    "image_url = excluded.image_url, image_alt = excluded.image_alt",
  ).bind(name, name, u.author_title ?? "", u.bio ?? "", u.image_url ?? "", u.image_alt ?? "").run();
}
async function deleteAuthorMirror(env: Env, displayName: string | null): Promise<void> {
  const name = (displayName ?? "").trim();
  if (!name) return;
  await env.DB.prepare("DELETE FROM bylines WHERE id = ?").bind(name).run();
}
async function displayNameTaken(env: Env, name: string, exceptId?: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT id FROM cms_users WHERE display_name = ?").bind(name).first<{ id: string }>();
  return !!row && row.id !== exceptId;
}
interface UserProfileInput { displayName?: string; authorTitle?: string; bio?: string; imageUrl?: string; imageAlt?: string; }
async function insertUser(env: Env, email: string, password: string, role: string, profile?: UserProfileInput): Promise<UserRow> {
  const id = crypto.randomUUID();
  const hash = await hashPassword(password);
  await env.DB.prepare(
    "INSERT INTO cms_users (id, email, display_name, role, locales, categories, status, password_hash, author_title, bio, image_url, image_alt) " +
    "VALUES (?, ?, ?, ?, '[]', '[]', 'active', ?, ?, ?, ?, ?)",
  ).bind(id, email, profile?.displayName ?? "", role, hash,
    profile?.authorTitle ?? "", profile?.bio ?? "", profile?.imageUrl ?? "", profile?.imageAlt ?? "").run();
  const created = await userById(env, id);
  if (!created) throw new Error("user insert failed");
  await syncAuthorMirror(env, created);
  return created;
}

/* ---------- チャレンジ (KV, 300秒) ---------- */
async function loadChallenge(env: Env, id: string): Promise<{ userId: string } | Response> {
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) {
    return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  }
  const raw = await env.SESSIONS.get(`challenge:${id}`);
  if (!raw) return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  const ch = JSON.parse(raw) as { userId: string; expiresAt: number };
  if (ch.expiresAt < Date.now()) {
    await env.SESSIONS.delete(`challenge:${id}`);
    return error("AUTH_CHALLENGE_EXPIRED", "Authentication challenge has expired.", 401);
  }
  return { userId: ch.userId };
}

/* ---------- セッション発行・失効 ---------- */
async function createSessionResponse(env: Env, user: UserRow, extra: Record<string, unknown> = {}): Promise<Response> {
  const id = crypto.randomUUID();
  const csrf = crypto.randomUUID();
  const session: SessionData = {
    accessToken: randomToken(48), refreshToken: randomToken(48),
    accessExpiresAt: Date.now() + 600_000, csrf,
    email: user.email, role: user.role, userId: user.id,
  };
  await env.SESSIONS.put(`session:${id}`, JSON.stringify(session), { expirationTtl: SESSION_TTL });
  await env.SESSIONS.put(`refresh:${session.refreshToken}`, id, { expirationTtl: SESSION_TTL });
  const idxKey = `usess:${user.id}`;
  const list = parseJson<string[]>(await env.SESSIONS.get(idxKey), []);
  list.push(id);
  await env.SESSIONS.put(idxKey, JSON.stringify(list), { expirationTtl: SESSION_TTL });
  const headers = new Headers({ "content-type": "application/json" });
  headers.append("set-cookie", sessionCookie(id, SESSION_TTL));
  headers.append("set-cookie", csrfCookie(csrf));
  return new Response(
    JSON.stringify({ success: true, data: { email: user.email, role: user.role, csrf, ...extra } }),
    { status: 200, headers },
  );
}
async function deleteSession(env: Env, id: string): Promise<void> {
  const raw = await env.SESSIONS.get(`session:${id}`);
  if (raw) {
    try {
      const s = JSON.parse(raw) as SessionData;
      await env.SESSIONS.delete(`refresh:${s.refreshToken}`);
    } catch { /* ignore */ }
  }
  await env.SESSIONS.delete(`session:${id}`);
}
async function revokeAllSessions(env: Env, userId: string): Promise<void> {
  const idxKey = `usess:${userId}`;
  const list = parseJson<string[]>(await env.SESSIONS.get(idxKey), []);
  for (const id of list) await deleteSession(env, id);
  await env.SESSIONS.delete(idxKey);
}

/* ---------- 認証開始系ハンドラ ---------- */
async function handleSetup(env: Env, body: Record<string, unknown>): Promise<Response> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS c FROM cms_users WHERE password_hash IS NOT NULL").first<{ c: number }>();
  if ((row?.c ?? 0) > 0) return error("AUTH_FORBIDDEN", "Setup is already complete.", 403);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email.includes("@") || password.length < 12 || password.length > 256) {
    return error("CONTENT_VALIDATION_FAILED", "Invalid user input.", 422);
  }
  const user = await insertUser(env, email, password, "super_admin");
  return json({ success: true, data: meResponse(user) }, 201);
}

async function handleLogin(env: Env, request: Request, body: Record<string, unknown>): Promise<Response> {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email.includes("@") || !password || password.length > 256) {
    return error("AUTH_INVALID_INPUT", "Invalid login request.", 400);
  }
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await rateOk(env, `login:acct:${email}`, 5, 60)) || !(await rateOk(env, `login:ip:${ip}`, 20, 60))) {
    return errRateLimited();
  }
  const user = await userByEmail(env, email);
  if (!user || user.status !== "active" || !user.password_hash) return errInvalidCredentials();
  if (!(await verifyPassword(password, user.password_hash))) return errInvalidCredentials();
  const challengeId = crypto.randomUUID();
  await env.SESSIONS.put(
    `challenge:${challengeId}`,
    JSON.stringify({ userId: user.id, expiresAt: Date.now() + CHALLENGE_TTL_SECONDS * 1000 }),
    { expirationTtl: CHALLENGE_TTL_SECONDS },
  );
  return json({
    success: true,
    data: {
      challenge_id: challengeId, requires_2fa: true,
      expires_in: CHALLENGE_TTL_SECONDS, enrollment_required: !user.totp_secret,
    },
  });
}

async function handleEnroll(env: Env, body: Record<string, unknown>): Promise<Response> {
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  if (!challengeId) return error("AUTH_INVALID_INPUT", "Invalid enrollment request.", 400);
  const ch = await loadChallenge(env, challengeId);
  if (ch instanceof Response) return ch;
  const user = await userById(env, ch.userId);
  if (!user) return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  if (user.totp_secret) return error("TOTP_ALREADY_ENROLLED", "Two-factor authentication is already enrolled.", 409);
  const secret = crypto.getRandomValues(new Uint8Array(20));
  const enc = await encryptSecret(env, secret);
  const expires = new Date(Date.now() + PENDING_TOTP_SECONDS * 1000).toISOString();
  await env.DB.prepare("UPDATE cms_users SET totp_pending = ?, totp_pending_expires = ? WHERE id = ?")
    .bind(enc, expires, user.id).run();
  const b32 = base32Encode(secret);
  const otpauth = `otpauth://totp/${TOTP_ISSUER}:${encodeURIComponent(user.email)}?secret=${b32}&issuer=${TOTP_ISSUER}&algorithm=SHA1&digits=6&period=30`;
  return json({ success: true, data: { otpauth_uri: otpauth, secret_base32: b32, expires_in: PENDING_TOTP_SECONDS } });
}

async function handleConfirm(env: Env, body: Record<string, unknown>): Promise<Response> {
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!challengeId || !/^\d{6}$/.test(code)) return error("AUTH_INVALID_INPUT", "Invalid confirmation request.", 400);
  const ch = await loadChallenge(env, challengeId);
  if (ch instanceof Response) return ch;
  const user = await userById(env, ch.userId);
  if (!user) return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  if (!user.totp_pending) return error("TOTP_NOT_PENDING", "No pending two-factor enrollment.", 409);
  if (!user.totp_pending_expires || new Date(user.totp_pending_expires).getTime() < Date.now()) {
    return error("TOTP_ENROLL_EXPIRED", "Enrollment has expired. Start again.", 401);
  }
  const secret = await decryptSecret(env, user.totp_pending);
  if (!(await totpCheck(secret, code))) return error("AUTH_INVALID_CODE", "Authentication failed.", 401);
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, genRecoveryCode);
  const hashes = await Promise.all(codes.map((c) => sha256Hex(c)));
  await env.DB.prepare(
    "UPDATE cms_users SET totp_secret = ?, totp_pending = NULL, totp_pending_expires = NULL, recovery_codes = ? WHERE id = ?",
  ).bind(user.totp_pending, JSON.stringify(hashes), user.id).run();
  await env.SESSIONS.delete(`challenge:${challengeId}`);
  const fresh = await userById(env, user.id);
  return createSessionResponse(env, fresh ?? user, { recovery_codes: codes });
}

async function handleVerify(env: Env, body: Record<string, unknown>): Promise<Response> {
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!challengeId || !/^\d{6}$/.test(code)) return error("AUTH_INVALID_INPUT", "Invalid 2FA request.", 400);
  if (!(await rateOk(env, `2fa:${challengeId}`, 5, 60))) return errRateLimited();
  const ch = await loadChallenge(env, challengeId);
  if (ch instanceof Response) return ch;
  const user = await userById(env, ch.userId);
  if (!user) return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  if (!user.totp_secret) return error("TOTP_NOT_ENROLLED", "Two-factor authentication is not enrolled.", 409);
  const secret = await decryptSecret(env, user.totp_secret);
  if (!(await totpCheck(secret, code))) return error("AUTH_INVALID_CODE", "Authentication failed.", 401);
  await env.SESSIONS.delete(`challenge:${challengeId}`);
  return createSessionResponse(env, user);
}

async function handleRecovery(env: Env, body: Record<string, unknown>): Promise<Response> {
  const challengeId = typeof body.challenge_id === "string" ? body.challenge_id : "";
  const code = typeof body.code === "string" ? body.code : "";
  if (!challengeId || !code) return error("AUTH_INVALID_INPUT", "Invalid recovery request.", 400);
  if (!(await rateOk(env, `recovery:${challengeId}`, 5, 60))) return errRateLimited();
  const ch = await loadChallenge(env, challengeId);
  if (ch instanceof Response) return ch;
  const user = await userById(env, ch.userId);
  if (!user) return error("AUTH_CHALLENGE_INVALID", "Authentication challenge is invalid.", 401);
  const hash = await sha256Hex(code.trim().toUpperCase());
  const hashes = parseJson<string[]>(user.recovery_codes, []);
  const idx = hashes.indexOf(hash);
  if (idx < 0) return error("AUTH_INVALID_CODE", "Authentication failed.", 401);
  hashes.splice(idx, 1);
  await env.DB.prepare("UPDATE cms_users SET recovery_codes = ? WHERE id = ?")
    .bind(JSON.stringify(hashes), user.id).run();
  await env.SESSIONS.delete(`challenge:${challengeId}`);
  return createSessionResponse(env, user);
}

async function handleRefresh(env: Env, body: Record<string, unknown>): Promise<Response> {
  const token = typeof body.refresh_token === "string" ? body.refresh_token : "";
  if (!token) return error("AUTH_INVALID_INPUT", "Invalid refresh request.", 400);
  if (!(await rateOk(env, `refresh:${await sha256Hex(token)}`, 30, 60))) return errRateLimited();
  const sessionId = await env.SESSIONS.get(`refresh:${token}`);
  if (!sessionId) return error("AUTH_REFRESH_INVALID", "Refresh token is invalid.", 401);
  const raw = await env.SESSIONS.get(`session:${sessionId}`);
  if (!raw) return error("AUTH_REFRESH_INVALID", "Refresh token is invalid.", 401);
  const session = JSON.parse(raw) as SessionData;
  await env.SESSIONS.delete(`refresh:${token}`);
  session.accessToken = randomToken(48);
  session.refreshToken = randomToken(48);
  session.accessExpiresAt = Date.now() + 600_000;
  await env.SESSIONS.put(`session:${sessionId}`, JSON.stringify(session), { expirationTtl: SESSION_TTL });
  await env.SESSIONS.put(`refresh:${session.refreshToken}`, sessionId, { expirationTtl: SESSION_TTL });
  return json({
    success: true,
    data: { access_token: session.accessToken, refresh_token: session.refreshToken, token_type: "Bearer", expires_in: 600 },
  });
}

/* ---------- /api/v1/* ルーター ---------- */
async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  let body: Record<string, unknown> = {};
  if (method !== "GET" && method !== "HEAD") {
    try { body = JSON.parse(await request.text()) as Record<string, unknown>; } catch { body = {}; }
  }

  if (method === "POST" && path === "/api/v1/auth/setup") return handleSetup(env, body);
  if (method === "POST" && path === "/api/v1/auth/login") return handleLogin(env, request, body);
  if (method === "POST" && path === "/api/v1/auth/2fa/enroll") return handleEnroll(env, body);
  if (method === "POST" && path === "/api/v1/auth/2fa/confirm") return handleConfirm(env, body);
  if (method === "POST" && path === "/api/v1/auth/2fa/verify") return handleVerify(env, body);
  if (method === "POST" && path === "/api/v1/auth/2fa/recovery") return handleRecovery(env, body);
  if (method === "POST" && path === "/api/v1/auth/refresh") return handleRefresh(env, body);

  /* --- 以降はセッション必須 + CSRF検証 (mutating) --- */
  const session = await loadSession(env, request);
  if (!session) return error("AUTH_REQUIRED", "Authentication required.", 401);
  if (method !== "GET" && method !== "HEAD") {
    const csrfHeader = request.headers.get("x-csrf-token");
    const csrfCookieValue = readCookie(request, CSRF_COOKIE);
    if (!csrfHeader || csrfHeader !== session.data.csrf || (csrfCookieValue && csrfCookieValue !== csrfHeader)) {
      return error("CSRF_REJECTED", "CSRF token mismatch.", 403);
    }
  }
  const sessionUser = async () => (await userById(env, session.data.userId)) ?? (await userByEmail(env, session.data.email));

  if (method === "GET" && path === "/api/v1/auth/me") {
    const user = await sessionUser();
    if (!user) return error("AUTH_TOKEN_INVALID", "Access token is invalid or expired.", 401);
    return json({ success: true, data: meResponse(user) });
  }
  if (method === "POST" && path === "/api/v1/auth/logout") {
    await deleteSession(env, session.id);
    return json({ success: true, data: { revoked: true } }, 200, { "set-cookie": sessionCookie("", 0) });
  }
  if (method === "POST" && path === "/api/v1/auth/logout-all") {
    const user = await sessionUser();
    if (user) await revokeAllSessions(env, user.id);
    return json({ success: true, data: { revoked: true } }, 200, { "set-cookie": sessionCookie("", 0) });
  }
  if (method === "POST" && path === "/api/v1/auth/password") {
    const current = typeof body.current_password === "string" ? body.current_password : "";
    const next = typeof body.new_password === "string" ? body.new_password : "";
    if (!next || next.length < 12 || next.length > 256) {
      return error("CONTENT_VALIDATION_FAILED", "New password must be 12-256 characters.", 422);
    }
    const user = await sessionUser();
    if (!user) return error("AUTH_TOKEN_INVALID", "Access token is invalid or expired.", 401);
    if (!(await rateOk(env, `password:${user.id}`, 3, 60))) return errRateLimited();
    if (!user.password_hash || !(await verifyPassword(current, user.password_hash))) return errInvalidCredentials();
    const hash = await hashPassword(next);
    await env.DB.prepare("UPDATE cms_users SET password_hash = ? WHERE id = ?").bind(hash, user.id).run();
    await revokeAllSessions(env, user.id);
    return json({ success: true, data: { changed: true } }, 200, { "set-cookie": sessionCookie("", 0) });
  }
  if (method === "POST" && path === "/api/v1/auth/users") {
    if (session.data.role !== "super_admin") return error("AUTH_FORBIDDEN", "Insufficient permissions.", 403);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role = typeof body.role === "string" ? body.role : "";
    if (!email.includes("@") || password.length < 12 || !["super_admin", "admin", "editor", "viewer"].includes(role)) {
      return error("CONTENT_VALIDATION_FAILED", "Invalid user input.", 422);
    }
    if (await userByEmail(env, email)) return error("USER_EXISTS", "User already exists.", 409);
    const pstr = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    const profile: UserProfileInput = {
      displayName: typeof body.display_name === "string" ? body.display_name.trim().slice(0, 100) : "",
      authorTitle: pstr(body.author_title, 100), bio: pstr(body.bio, 2000),
      imageUrl: pstr(body.image_url, 500000), imageAlt: pstr(body.image_alt, 200),
    };
    if (profile.displayName && (await displayNameTaken(env, profile.displayName))) {
      return error("USER_EXISTS", "Display name already exists.", 409);
    }
    const created = await insertUser(env, email, password, role, profile);
    return json({ success: true, data: userResponse(created) }, 201);
  }
  if (method === "GET" && path === "/api/v1/auth/users") {
    if ((ROLE_RANK[session.data.role] ?? 0) < 2) return error("AUTH_FORBIDDEN", "Insufficient permissions.", 403);
    const { results } = await env.DB.prepare("SELECT * FROM cms_users ORDER BY email").all<UserRow>();
    return json({ success: true, data: results.map(userResponse) });
  }
  const userMatch = /^\/api\/v1\/auth\/users\/([^/]+)$/.exec(path);
  if (method === "PUT" && userMatch) {
    if ((ROLE_RANK[session.data.role] ?? 0) < 2) return error("AUTH_FORBIDDEN", "Insufficient permissions.", 403);
    const target = await userById(env, decodeURIComponent(userMatch[1]));
    if (!target) return error("USER_NOT_FOUND", "User not found.", 404);
    const newRole = typeof body.role === "string" ? body.role : target.role;
    if (!["super_admin", "admin", "editor", "viewer"].includes(newRole)) {
      return error("CONTENT_VALIDATION_FAILED", "Invalid role.", 422);
    }
    if (newRole !== target.role && session.data.role !== "super_admin") {
      return error("AUTH_FORBIDDEN", "Role changes require super_admin.", 403);
    }
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);
    const oldName = (target.display_name ?? "").trim();
    const newName = typeof body.display_name === "string" ? body.display_name.trim().slice(0, 100) : oldName;
    if (newName !== oldName && newName && (await displayNameTaken(env, newName, target.id))) {
      return error("USER_EXISTS", "Display name already exists.", 409);
    }
    const fields: Record<string, unknown> = {
      display_name: newName, role: newRole,
      author_title: str(body.author_title, 100) ?? target.author_title ?? "",
      bio: str(body.bio, 2000) ?? target.bio ?? "",
      image_url: str(body.image_url, 500000) ?? target.image_url ?? "",
      image_alt: str(body.image_alt, 200) ?? target.image_alt ?? "",
    };
    if (Array.isArray(body.locales)) fields.locales = JSON.stringify(body.locales);
    if (Array.isArray(body.categories)) fields.categories = JSON.stringify(body.categories);
    const cols = Object.keys(fields);
    await env.DB.prepare(`UPDATE cms_users SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
      .bind(...cols.map((c) => fields[c] as string), target.id).run();
    if (newName !== oldName) {
      if (oldName) {
        await deleteAuthorMirror(env, oldName);
        if (newName) {
          // 記事の著者参照 (posts.bylines は表示名のJSON配列) を新しい表示名へ書き換える
          const { results: postRows } = await env.DB.prepare("SELECT id, bylines FROM posts").all<{ id: string; bylines: string }>();
          for (const pr of postRows) {
            const names = parseJson<string[]>(pr.bylines, []);
            if (names.includes(oldName)) {
              await env.DB.prepare("UPDATE posts SET bylines = ? WHERE id = ?")
                .bind(JSON.stringify(names.map((n) => (n === oldName ? newName : n))), pr.id).run();
            }
          }
        }
      }
    }
    const updated = await userById(env, target.id);
    if (updated) await syncAuthorMirror(env, updated);
    return json({ success: true, data: updated ? userResponse(updated) : null });
  }
  const disableMatch = /^\/api\/v1\/auth\/users\/([^/]+)\/disable$/.exec(path);
  if (method === "POST" && disableMatch) {
    if ((ROLE_RANK[session.data.role] ?? 0) < 2) return error("AUTH_FORBIDDEN", "Insufficient permissions.", 403);
    const target = await userById(env, decodeURIComponent(disableMatch[1]));
    if (!target) return error("USER_NOT_FOUND", "User not found.", 404);
    // ガード: 自分自身と、最後の有効な super_admin は無効化できない (全員締め出し防止)
    if (target.id === session.data.userId) {
      return error("USER_SELF_DISABLE", "You cannot disable your own account.", 409);
    }
    if (target.role === "super_admin" && target.status === "active") {
      const { results } = await env.DB.prepare(
        "SELECT COUNT(*) AS c FROM cms_users WHERE role = 'super_admin' AND status = 'active'",
      ).all<{ c: number }>();
      if ((results[0]?.c ?? 0) <= 1) {
        return error("USER_LAST_SUPER_ADMIN", "The last active super_admin cannot be disabled.", 409);
      }
    }
    await env.DB.prepare("UPDATE cms_users SET status = 'disabled' WHERE id = ?").bind(target.id).run();
    await revokeAllSessions(env, target.id);
    return json({ success: true, data: { disabled: true } });
  }
  if (method === "POST" && path === "/api/v1/content/render") {
    const invalid = validateContent(body.content);
    if (invalid) return invalid;
    return json(renderContentData(body.content as string));
  }
  if (method === "POST" && path === "/api/v1/content/sanitize") {
    const invalid = validateContent(body.content);
    if (invalid) return invalid;
    return json({ html: sanitizeHtml(body.content as string), sanitized: true, sanitizer_version: SANITIZER_VERSION });
  }
  if (method === "POST" && path === "/api/v1/content/validate") {
    const invalid = validateContent(body.content);
    if (invalid) return invalid;
    return json({ valid: true, characters: [...(body.content as string)].length });
  }
  if (method === "POST" && path === "/api/v1/content/preview") {
    const invalid = validateContent(body.content);
    if (invalid) return invalid;
    return json({ success: true, data: previewContentData(body.content as string) });
  }
  return error("NOT_FOUND", "Unknown route.", 404);
}

/* ============================================================
   /cms/* — D1 記事 API (P1 API設計 / 仕様書 §3.2)
   セッション必須 + CSRF (変更系) + ロール検証は既存の仕組みを再利用。
   本文の保存は BFF 内蔵のサニタイザ (renderContentData) を経由する。
   ============================================================ */

const ROLE_RANK: Record<string, number> = { viewer: 0, editor: 1, admin: 2, super_admin: 3 };
const POST_STATUSES = new Set(["draft", "in_review", "approved", "scheduled", "live", "archived"]);

interface PostRow {
  id: string; kind: string; title: string; eyebrow: string | null; excerpt: string | null;
  body_blocks: string; body_md: string | null; sanitized_html: string | null;
  featured: number; featured_rank: number | null; category: string | null; tags: string;
  locale: string; translation_of: string | null; bylines: string; status: string;
  published_at: string | null; scheduled_at: string | null; updated_at: string;
  views: number; noindex: number; canonical: string | null; featured_media: string | null;
  origin: string | null;
}

function parseJson<T>(text: string | null, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

function postToApi(r: PostRow): Record<string, unknown> {
  return {
    id: r.id, kind: r.kind, title: r.title, eyebrow: r.eyebrow ?? "", excerpt: r.excerpt ?? "",
    bodyBlocks: parseJson<unknown[]>(r.body_blocks, []), bodyMd: r.body_md, sanitizedHtml: r.sanitized_html,
    featured: !!r.featured, featuredRank: r.featured_rank, category: r.category,
    tags: parseJson<string[]>(r.tags, []), locale: r.locale, translationOf: r.translation_of,
    bylines: parseJson<string[]>(r.bylines, []), status: r.status,
    publishedAt: r.published_at, scheduledAt: r.scheduled_at, updatedAt: r.updated_at,
    views: r.views, noindex: !!r.noindex, canonical: r.canonical ?? "", featuredMedia: r.featured_media,
    origin: r.origin ?? "",
  };
}

async function loadSiteConfigMap(env: Env): Promise<Record<string, unknown>> {
  const { results } = await env.DB.prepare("SELECT key, value FROM site_config").all<{ key: string; value: string }>();
  const map: Record<string, unknown> = {};
  for (const row of results) {
    try { map[row.key] = JSON.parse(row.value); } catch { map[row.key] = row.value; }
  }
  return map;
}

/** D1 の live 記事から site-data.js と同形の RawSiteData を組み立てる (ルートB配信と publish の共通処理) */
async function assembleSiteData(env: Env): Promise<Record<string, unknown>> {
  const cfg = await loadSiteConfigMap(env);
  const { results: postRows } = await env.DB.prepare(
    "SELECT * FROM posts WHERE status = 'live' AND kind = 'post'",
  ).all<PostRow>();
  const featuredOrder: string[] = Array.isArray(cfg.featuredOrder) ? (cfg.featuredOrder as string[]) : [];
  const rankOf = (p: PostRow): number => {
    if (!p.featured) return 1000;
    const idx = featuredOrder.indexOf(p.id);
    return idx >= 0 ? idx : (p.featured_rank ?? 900);
  };
  const posts = [...postRows].sort((a, b) => {
    const ra = rankOf(a);
    const rb = rankOf(b);
    if (ra !== rb) return ra - rb;
    return (b.published_at ?? b.updated_at).localeCompare(a.published_at ?? a.updated_at);
  });
  const { results: termRows } = await env.DB.prepare(
    "SELECT * FROM terms WHERE kind = 'category' ORDER BY sort ASC",
  ).all<{ id: string; name: string; description: string | null }>();
  const { results: bylineRows } = await env.DB.prepare("SELECT * FROM bylines").all<{
    id: string; name: string; role: string; bio: string; image_url: string; image_alt: string;
  }>();
  const { results: mediaRows } = await env.DB.prepare("SELECT * FROM media").all<{
    id: string; name: string; alt: string; url: string;
  }>();
  const bylineName = new Map(bylineRows.map((b) => [b.id, b.name]));
  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
  const categories: Record<string, string> = {};
  const categoryDescriptions: Record<string, string> = {};
  for (const t of termRows) { categories[t.id] = t.name; categoryDescriptions[t.id] = t.description ?? ""; }
  const authorProfiles: Record<string, unknown> = {};
  for (const b of bylineRows) {
    authorProfiles[b.name] = { role: b.role, bio: b.bio, image: b.image_url, imageAlt: b.image_alt };
  }
  const media: Record<string, string> = {};
  for (const m of mediaRows) media[m.name] = m.url;
  const fmtDate = (iso: string) => iso.slice(0, 10).replace(/-/g, ".");
  const articles = posts.map((p) => {
    const fm = p.featured_media ? mediaById.get(p.featured_media) : undefined;
    return {
      id: p.id,
      ...(p.featured ? { featured: true } : {}),
      ...(p.origin === "notion" ? { viaNotion: true } : {}),
      category: p.category ?? "",
      title: p.title,
      excerpt: p.excerpt ?? "",
      author: (p.bylines && bylineName.get(parseJson<string[]>(p.bylines, [])[0])) || "編集部",
      date: fmtDate(p.published_at ?? p.updated_at),
      image: fm?.url ?? "",
      imageAlt: fm?.alt || p.title,
      content: parseJson<unknown[]>(p.body_blocks, []),
    };
  });
  return {
    site: {
      name: cfg.name ?? "", shortName: cfg.shortName ?? "", tagline: cfg.tagline ?? "",
      nav: cfg.nav ?? [], legal: cfg.legal ?? [], contact: cfg.contact ?? {},
      copyright: cfg.copyright ?? "", prSlots: cfg.prSlots ?? { article: "", home: "" },
    },
    categories, categoryDescriptions, authorProfiles, media, articles,
  };
}

/** Heroku /content/render でサニタイズ。API_BASE 未設定 (ゲート6前) は null を返し保存を妨げない */
async function sanitizeMarkdown(_env: Env, md: string | null): Promise<string | null> {
  if (!md || !md.trim()) return null;
  return renderContentData(md).html;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = JSON.parse(await request.text()) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch { return null; }
}

function str(body: Record<string, unknown>, key: string, fallback = ""): string {
  const v = body[key];
  return typeof v === "string" ? v : fallback;
}

/** 外部連携トークンの検証。未設定なら常に false。生値同士ではなく SHA-256 同士を timing-safe 比較する */
async function checkIntegrationToken(env: Env, request: Request): Promise<boolean> {
  const expected = env.INTEGRATION_TOKEN;
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  const [givenHash, expectedHash] = await Promise.all([sha256Hex(match[1]), sha256Hex(expected)]);
  return timingSafeEqual(hexToBytes(givenHash), hexToBytes(expectedHash));
}

async function handleCms(request: Request, env: Env, url: URL): Promise<Response> {
  const method = request.method.toUpperCase();
  const seg = url.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } }); // ["cms", ...] (著者名など非ASCIIのIDに対応)

  /* 外部連携 (サービストークン): Authorization: Bearer <INTEGRATION_TOKEN> が一致すれば
     セッション/CSRF をスキップし editor 相当で扱う。許可は記事の取得・下書き作成・
     単一記事の内容更新 (PUT) と、メディアの一覧取得・作成・単一メディアの更新のみに
     絞る (Notion 同期が Notion の一時URL画像をメディアとして永続化するため。
     メディアの削除は不可)。公開 (live) はトークン経由では行えない
     (POST 時は draft に強制し、PUT ハンドラは status を変更しないため公開状態は維持される)。 */
  const isIntegration = await checkIntegrationToken(env, request);
  let session: { id: string; data: SessionData } | null = null;
  let actorRole: string;
  if (isIntegration) {
    const allowedIntegration =
      (seg[1] === "posts" && ((method === "GET") || (method === "POST" && seg.length === 2) || (method === "PUT" && seg.length === 3))) ||
      (seg[1] === "media" && ((seg.length === 2 && (method === "GET" || method === "POST")) || (seg.length === 3 && method === "PUT")));
    if (!allowedIntegration) return error("FORBIDDEN", "Integration token may only list/get posts, create drafts, update post content, and list/create/update media.", 403);
    actorRole = "editor";
  } else {
    session = await loadSession(env, request);
    if (!session) return error("AUTH_REQUIRED", "Authentication required.", 401);
    if (method !== "GET" && method !== "HEAD") {
      const csrfHeader = request.headers.get("x-csrf-token");
      const csrfCookieValue = readCookie(request, CSRF_COOKIE);
      if (!csrfHeader || csrfHeader !== session.data.csrf || (csrfCookieValue && csrfCookieValue !== csrfHeader)) {
        return error("CSRF_REJECTED", "CSRF token mismatch.", 403);
      }
    }
    const fresh = await ensureAccess(env, session.id, session.data);
    if (!fresh) return error("AUTH_SESSION_REVOKED", "Session expired.", 401);
    actorRole = fresh.role;
  }
  const rank = ROLE_RANK[actorRole] ?? 0;
  const need = (min: number) => rank >= min;
  const db = env.DB;
  const now = () => new Date().toISOString();

  try {
    /* ---------- bootstrap ---------- */
    if (seg.length === 2 && seg[1] === "bootstrap" && method === "GET") {
      const { results: posts } = await db.prepare("SELECT * FROM posts ORDER BY updated_at DESC").all<PostRow>();
      const { results: terms } = await db.prepare("SELECT * FROM terms ORDER BY sort ASC").all();
      const { results: bylines } = await db.prepare("SELECT * FROM bylines").all();
      const { results: media } = await db.prepare("SELECT * FROM media ORDER BY created_at ASC").all();
      const { results: builds } = await db.prepare("SELECT * FROM builds ORDER BY no DESC LIMIT 10").all();
      return json({ success: true, data: {
        csrf: session?.data.csrf ?? "",
        posts: posts.map(postToApi), terms, bylines, media,
        siteConfig: await loadSiteConfigMap(env), builds,
      } });
    }

    /* ---------- posts ---------- */
    if (seg[1] === "posts" && seg.length === 2 && method === "GET") {
      const status = url.searchParams.get("status");
      const category = url.searchParams.get("category");
      const q = url.searchParams.get("q");
      let sql = "SELECT * FROM posts WHERE 1 = 1";
      const binds: string[] = [];
      if (status) { sql += " AND status = ?"; binds.push(status); }
      if (category) { sql += " AND category = ?"; binds.push(category); }
      if (q) { sql += " AND (title LIKE ? OR excerpt LIKE ?)"; binds.push(`%${q}%`, `%${q}%`); }
      sql += " ORDER BY updated_at DESC";
      const { results } = await db.prepare(sql).bind(...binds).all<PostRow>();
      return json({ success: true, data: results.map(postToApi) });
    }
    if (seg[1] === "posts" && seg.length === 2 && method === "POST") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const id = str(body, "id");
      const title = str(body, "title");
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) return error("VALIDATION", "id must be a slug.", 422);
      if (!title) return error("VALIDATION", "title is required.", 422);
      const existing = await db.prepare("SELECT id FROM posts WHERE id = ?").bind(id).first();
      if (existing) return error("CONFLICT", "Post id already exists.", 409);
      const bodyMd = typeof body.bodyMd === "string" ? body.bodyMd : null;
      let sanitized: string | null = null;
      try { sanitized = await sanitizeMarkdown(env, bodyMd); }
      catch { return error("SANITIZE_UNAVAILABLE", "Sanitizer is unavailable; post was not saved.", 502); }
      let status = POST_STATUSES.has(str(body, "status")) ? str(body, "status") : "draft";
      if (isIntegration) status = "draft"; // 連携トークン経由の公開は禁止し、下書きに強制する
      if (status === "live" && !need(2)) return error("FORBIDDEN", "admin role required to publish.", 403);
      const ts = now();
      await db.prepare(
        `INSERT INTO posts (id, kind, title, eyebrow, excerpt, body_blocks, body_md, sanitized_html,
           featured, featured_rank, category, tags, locale, translation_of, bylines, status,
           published_at, scheduled_at, updated_at, views, noindex, canonical, featured_media, origin)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      ).bind(
        id, body.kind === "page" ? "page" : "post", title, str(body, "eyebrow"), str(body, "excerpt"),
        JSON.stringify(Array.isArray(body.bodyBlocks) ? body.bodyBlocks : []),
        bodyMd, sanitized,
        body.featured ? 1 : 0, typeof body.featuredRank === "number" ? body.featuredRank : null,
        typeof body.category === "string" ? body.category : null,
        JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
        body.locale === "en" ? "en" : "ja",
        typeof body.translationOf === "string" ? body.translationOf : null,
        JSON.stringify(Array.isArray(body.bylines) ? body.bylines : []),
        status, status === "live" ? ts : null,
        typeof body.scheduledAt === "string" ? body.scheduledAt : null, ts,
        body.noindex ? 1 : 0, str(body, "canonical"),
        typeof body.featuredMedia === "string" ? body.featuredMedia : null,
        body.origin === "notion" ? "notion" : "",
      ).run();
      const created = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first<PostRow>();
      return json({ success: true, data: created ? postToApi(created) : null }, 201);
    }
    if (seg[1] === "posts" && seg.length === 3 && method === "GET") {
      const row = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(seg[2]).first<PostRow>();
      if (!row) return error("NOT_FOUND", "Post not found.", 404);
      return json({ success: true, data: postToApi(row) });
    }
    if (seg[1] === "posts" && seg.length === 3 && method === "PUT") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const row = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(seg[2]).first<PostRow>();
      if (!row) return error("NOT_FOUND", "Post not found.", 404);
      const bodyMd = typeof body.bodyMd === "string" ? body.bodyMd : row.body_md;
      let sanitized = row.sanitized_html;
      if (bodyMd !== row.body_md) {
        try { sanitized = await sanitizeMarkdown(env, bodyMd); }
        catch { return error("SANITIZE_UNAVAILABLE", "Sanitizer is unavailable; post was not saved.", 502); }
      }
      const ts = now();
      await db.prepare(
        `UPDATE posts SET title = ?, eyebrow = ?, excerpt = ?, body_blocks = ?, body_md = ?,
           sanitized_html = ?, featured = ?, featured_rank = ?, category = ?, tags = ?,
           translation_of = ?, bylines = ?, scheduled_at = ?, updated_at = ?, noindex = ?,
           canonical = ?, featured_media = ?, origin = ? WHERE id = ?`,
      ).bind(
        str(body, "title", row.title), str(body, "eyebrow", row.eyebrow ?? ""), str(body, "excerpt", row.excerpt ?? ""),
        JSON.stringify(Array.isArray(body.bodyBlocks) ? body.bodyBlocks : parseJson(row.body_blocks, [])),
        bodyMd, sanitized,
        body.featured === undefined ? row.featured : body.featured ? 1 : 0,
        typeof body.featuredRank === "number" ? body.featuredRank : row.featured_rank,
        typeof body.category === "string" ? body.category : row.category,
        JSON.stringify(Array.isArray(body.tags) ? body.tags : parseJson(row.tags, [])),
        typeof body.translationOf === "string" ? body.translationOf : row.translation_of,
        JSON.stringify(Array.isArray(body.bylines) ? body.bylines : parseJson(row.bylines, [])),
        typeof body.scheduledAt === "string" ? body.scheduledAt : row.scheduled_at, ts,
        body.noindex === undefined ? row.noindex : body.noindex ? 1 : 0,
        str(body, "canonical", row.canonical ?? ""),
        typeof body.featuredMedia === "string" ? body.featuredMedia : row.featured_media,
        body.origin === "notion" ? "notion" : body.origin === "" ? "" : (row.origin ?? ""),
        seg[2],
      ).run();
      const updated = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(seg[2]).first<PostRow>();
      return json({ success: true, data: updated ? postToApi(updated) : null });
    }
    if (seg[1] === "posts" && seg.length === 4 && seg[3] === "status" && method === "POST") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const status = str(body, "status");
      if (!POST_STATUSES.has(status)) return error("VALIDATION", "Unknown status.", 422);
      if (status === "live" && !need(2)) return error("FORBIDDEN", "admin role required to publish.", 403);
      const row = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(seg[2]).first<PostRow>();
      if (!row) return error("NOT_FOUND", "Post not found.", 404);
      const publishedAt = status === "live" ? (row.published_at ?? now()) : row.published_at;
      await db.prepare("UPDATE posts SET status = ?, published_at = ?, updated_at = ? WHERE id = ?")
        .bind(status, publishedAt, now(), seg[2]).run();
      const updated = await db.prepare("SELECT * FROM posts WHERE id = ?").bind(seg[2]).first<PostRow>();
      return json({ success: true, data: updated ? postToApi(updated) : null });
    }
    if (seg[1] === "posts" && seg.length === 3 && method === "DELETE") {
      if (!need(2)) return error("FORBIDDEN", "admin role required.", 403);
      const row = await db.prepare("SELECT id FROM posts WHERE id = ?").bind(seg[2]).first();
      if (!row) return error("NOT_FOUND", "Post not found.", 404);
      await db.prepare("UPDATE posts SET status = 'archived', updated_at = ? WHERE id = ?").bind(now(), seg[2]).run();
      return json({ success: true, data: { id: seg[2], status: "archived" } });
    }

    /* ---------- terms / bylines / media (単純CRUD) ---------- */
    const simpleTables: Record<string, { table: string; columns: string[] }> = {
      terms: { table: "terms", columns: ["id", "kind", "name", "slug", "parent_id", "sort", "description"] },
      bylines: { table: "bylines", columns: ["id", "name", "role", "bio", "image_url", "image_alt"] },
      media: { table: "media", columns: ["id", "name", "alt", "credit", "r2_key", "url", "created_at"] },
    };
    const camelToSnake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    if (seg[1] in simpleTables && seg.length === 2 && method === "GET") {
      const { table } = simpleTables[seg[1]];
      const { results } = await db.prepare(`SELECT * FROM ${table}`).all();
      return json({ success: true, data: results });
    }
    if (seg[1] === "bylines" && method !== "GET") {
      // 著者プロフィールはアカウント (cms_users) が正。bylines はミラーなので直接書き換え不可。
      return error("METHOD_NOT_ALLOWED", "Bylines are managed through user accounts.", 405);
    }
    if (seg[1] in simpleTables && seg.length === 2 && method === "POST") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const { table, columns } = simpleTables[seg[1]];
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const values: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body)) values[camelToSnake(k)] = v;
      if (table === "media" && !values.id && typeof values.name === "string") values.id = values.name;
      if (table === "media" && !values.created_at) values.created_at = now();
      if (!values.id) return error("VALIDATION", "id is required.", 422);
      const cols = columns.filter((c) => values[c] !== undefined);
      await db.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
        .bind(...cols.map((c) => values[c] as string | number | null)).run();
      const created = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(values.id as string).first();
      return json({ success: true, data: created }, 201);
    }
    if (seg[1] in simpleTables && seg.length === 3 && method === "PUT") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const { table, columns } = simpleTables[seg[1]];
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const values: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(body)) values[camelToSnake(k)] = v;
      const cols = columns.filter((c) => c !== "id" && values[c] !== undefined);
      if (!cols.length) return error("VALIDATION", "No fields to update.", 422);
      await db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`)
        .bind(...cols.map((c) => values[c] as string | number | null), seg[2]).run();
      const updated = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(seg[2]).first();
      if (!updated) return error("NOT_FOUND", "Item not found.", 404);
      return json({ success: true, data: updated });
    }

    if (seg[1] in simpleTables && seg.length === 3 && method === "DELETE") {
      if (!need(1)) return error("FORBIDDEN", "editor role required.", 403);
      const { table } = simpleTables[seg[1]];
      const existing = await db.prepare(`SELECT id FROM ${table} WHERE id = ?`).bind(seg[2]).first();
      if (!existing) return error("NOT_FOUND", "Item not found.", 404);
      await db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(seg[2]).run();
      return json({ success: true, data: { id: seg[2], deleted: true } });
    }

    /* ---------- site-config ---------- */
    if (seg[1] === "site-config" && seg.length === 2 && method === "GET") {
      return json({ success: true, data: await loadSiteConfigMap(env) });
    }
    if (seg[1] === "site-config" && seg.length === 2 && method === "PUT") {
      if (!need(2)) return error("FORBIDDEN", "admin role required.", 403);
      const body = await readJsonBody(request);
      if (!body) return error("BAD_JSON", "Invalid JSON body.", 400);
      const stmts = Object.entries(body).map(([k, v]) =>
        db.prepare("INSERT INTO site_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
          .bind(k, typeof v === "string" ? v : JSON.stringify(v)));
      if (stmts.length) await db.batch(stmts);
      return json({ success: true, data: await loadSiteConfigMap(env) });
    }

    /* ---------- publish / builds (ルートB: 生成 + builds記録。配信は Blog Worker が D1 を直接読む) ---------- */
    if (seg[1] === "publish" && seg.length === 2 && method === "POST") {
      if (!need(2)) return error("FORBIDDEN", "admin role required.", 403);
      const body = await readJsonBody(request).catch(() => null);
      const siteData = await assembleSiteData(env);
      const maxRow = await db.prepare("SELECT COALESCE(MAX(no), 0) AS max_no FROM builds").first<{ max_no: number }>();
      const no = (maxRow?.max_no ?? 0) + 1;
      const key = `build:${no}`;
      await env.SESSIONS.put(key, JSON.stringify(siteData));
      await db.prepare("INSERT INTO builds (no, created_at, note, site_data_key) VALUES (?, ?, ?, ?)")
        .bind(no, now(), typeof body?.note === "string" ? body.note : "", `kv:${key}`).run();
      const articles = (siteData.articles as unknown[]).length;
      return json({ success: true, data: { buildNo: no, articleCount: articles, siteData } });
    }
    if (seg[1] === "builds" && seg.length === 2 && method === "GET") {
      const { results } = await db.prepare("SELECT * FROM builds ORDER BY no DESC").all();
      return json({ success: true, data: results });
    }
    if (seg[1] === "builds" && seg.length === 4 && seg[3] === "rollback" && method === "POST") {
      if (!need(2)) return error("FORBIDDEN", "admin role required.", 403);
      const no = Number(seg[2]);
      const build = await db.prepare("SELECT * FROM builds WHERE no = ?").bind(no)
        .first<{ no: number; site_data_key: string }>();
      if (!build) return error("NOT_FOUND", "Build not found.", 404);
      const raw = await env.SESSIONS.get(build.site_data_key.replace(/^kv:/, ""));
      if (!raw) return error("NOT_FOUND", "Build snapshot is missing.", 404);
      const snap = JSON.parse(raw) as {
        site: Record<string, unknown>; categories: Record<string, string>;
        categoryDescriptions: Record<string, string>;
        authorProfiles: Record<string, { role: string; bio: string; image: string; imageAlt: string }>;
        media: Record<string, string>;
        articles: Array<Record<string, unknown>>;
      };
      const stmts: D1PreparedStatement[] = [];
      stmts.push(db.prepare("DELETE FROM posts"), db.prepare("DELETE FROM terms"),
        db.prepare("DELETE FROM bylines"), db.prepare("DELETE FROM media"), db.prepare("DELETE FROM site_config"));
      let sort = 0;
      for (const [id, name] of Object.entries(snap.categories)) {
        stmts.push(db.prepare("INSERT INTO terms (id, kind, name, slug, parent_id, sort, description) VALUES (?, 'category', ?, ?, NULL, ?, ?)")
          .bind(id, name, id, sort++, snap.categoryDescriptions[id] ?? ""));
      }
      for (const [name, p] of Object.entries(snap.authorProfiles)) {
        stmts.push(db.prepare("INSERT INTO bylines (id, name, role, bio, image_url, image_alt) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(name, name, p.role, p.bio, p.image, p.imageAlt));
      }
      const mediaIdByUrl = new Map<string, string>();
      for (const [key, url] of Object.entries(snap.media)) {
        mediaIdByUrl.set(url, key);
        stmts.push(db.prepare("INSERT INTO media (id, name, alt, credit, r2_key, url, created_at) VALUES (?, ?, '', '', NULL, ?, ?)")
          .bind(key, key, url, now()));
      }
      const featuredIds = snap.articles.filter((a) => a.featured).map((a) => a.id as string);
      for (const a of snap.articles) {
        const iso = String(a.date ?? "").replace(/\./g, "-");
        stmts.push(db.prepare(
          `INSERT INTO posts (id, kind, title, eyebrow, excerpt, body_blocks, body_md, sanitized_html,
             featured, featured_rank, category, tags, locale, translation_of, bylines, status,
             published_at, scheduled_at, updated_at, views, noindex, canonical, featured_media, origin)
           VALUES (?, 'post', ?, '', ?, ?, NULL, NULL, ?, ?, ?, '[]', 'ja', NULL, ?, 'live', ?, NULL, ?, 0, 0, '', ?, ?)`,
        ).bind(
          a.id, a.title, a.excerpt ?? "", JSON.stringify(a.content ?? []),
          a.featured ? 1 : 0, a.featured ? featuredIds.indexOf(a.id as string) : null,
          a.category ?? null, JSON.stringify([a.author ?? "編集部"]), iso, iso,
          mediaIdByUrl.get(a.image as string) ?? null, a.viaNotion ? "notion" : "",
        ));
      }
      for (const [k, v] of Object.entries(snap.site)) {
        stmts.push(db.prepare("INSERT INTO site_config (key, value) VALUES (?, ?)")
          .bind(k, typeof v === "string" ? v : JSON.stringify(v)));
      }
      stmts.push(db.prepare("INSERT INTO site_config (key, value) VALUES ('featuredOrder', ?)")
        .bind(JSON.stringify(featuredIds)));
      stmts.push(db.prepare("INSERT INTO site_config (key, value) VALUES ('categoryDescriptions', ?)")
        .bind(JSON.stringify(snap.categoryDescriptions)));
      await db.batch(stmts);
      const maxRow = await db.prepare("SELECT COALESCE(MAX(no), 0) AS max_no FROM builds").first<{ max_no: number }>();
      const newNo = (maxRow?.max_no ?? 0) + 1;
      await db.prepare("INSERT INTO builds (no, created_at, note, site_data_key) VALUES (?, ?, ?, ?)")
        .bind(newNo, now(), `rollback to #${no}`, build.site_data_key).run();
      return json({ success: true, data: { rolledBackTo: no, buildNo: newNo } });
    }

    return error("NOT_FOUND", "Unknown CMS route.", 404);
  } catch (e) {
    return error("INTERNAL", e instanceof Error ? e.message : "Internal error.", 500);
  }
}

/* コンソール (console.mgtc.jp / Heroku / ローカル開発) からのクロスオリジン呼び出しを許可する。
   認証は Cookie セッション + CSRF 二重送信で担保し、Origin は許可リストで制限する */
const CORS_ORIGINS = new Set([
  "https://console.mgtc.jp",
  "https://kotobuki-3c5cd9ccb776.herokuapp.com",
  "http://localhost:5173",
]);

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  if (!CORS_ORIGINS.has(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "vary": "Origin",
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      const headers = corsHeaders(request);
      if (Object.keys(headers).length) {
        return new Response(null, {
          status: 204,
          headers: {
            ...headers,
            "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
            "access-control-allow-headers": request.headers.get("access-control-request-headers") ?? "content-type, x-csrf-token",
            "access-control-max-age": "86400",
          },
        });
      }
      return new Response(null, { status: 204 });
    }
    const url = new URL(request.url);
    let res: Response;
    if (url.pathname.startsWith("/cms/")) {
      res = await handleCms(request, env, url);
    } else if (url.pathname.startsWith("/api/v1/")) {
      try {
        res = await handleApi(request, env, url);
      } catch (e) {
        res = error("INTERNAL_ERROR", "An internal error occurred.", 500);
      }
    } else {
      res = error("NOT_FOUND", "Unknown route.", 404);
    }
    const cors = corsHeaders(request);
    if (Object.keys(cors).length) {
      const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
      const h = new Headers(res.headers);
      if (cookies.length) {
        h.delete("set-cookie");
        for (const c of cookies) h.append("set-cookie", c);
      }
      for (const [k, v] of Object.entries(cors)) h.set(k, v);
      res = new Response(res.body, { status: res.status, headers: h });
    }
    return res;
  },
};
