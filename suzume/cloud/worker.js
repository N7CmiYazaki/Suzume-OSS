import {
  check,
  verify,
  password,
  digest,
  token,
  equal,
  seal,
  open,
  otp,
} from "./security.js";
import { operations } from "./operations.js";

const json = (value) =>
  Response.json(value, { headers: { "Cache-Control": "no-store" } });
const builtins = ["administrator", "viewer", "editor"];
const catalog = [
  "users.read",
  "users.create",
  "users.update",
  "users.delete",
  "audit.read",
];
const grants = (u) =>
  u.manager ? ["manage_users", ...catalog] : JSON.parse(u.grants);
const validEmail = (x) =>
  typeof x === "string" &&
  x.length <= 254 &&
  /^[^@\s:,<>]+@[^@\s:,<>]+\.[^@\s:,<>]+$/.test(x);

async function dispatch(req, env) {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/v1\/auth\//, "");
  check(path !== url.pathname, 404);
  const method = req.method;
  const route = method + " " + path;
  const db = env.DB;
  const sql = (s, ...args) =>
    args.length ? db.prepare(s).bind(...args) : db.prepare(s);
  const now = Date.now(),
    date = new Date(now).toISOString();
  const requestId = crypto.randomUUID();
  const audit = (
    user,
    action,
    target = user,
    before = null,
    after = null,
    result = "success",
  ) =>
    sql(
      "INSERT INTO audit VALUES(?,?,?,?,?,?,?,?,?)",
      crypto.randomUUID(),
      user,
      action,
      result,
      target,
      JSON.stringify(before),
      JSON.stringify(after),
      requestId,
      date,
    );
  async function limit(key, max = 6) {
    const bucket = await digest(key + ":" + Math.floor(now / 60000));
    const row = await sql(
      "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count",
      bucket,
      now + 120000,
    ).first();
    check(row.count <= max, 429, "時間をおいて再試行してください。");
  }
  const enabled =
    env.SUZUME_SETUP_KEY?.length >= 32 &&
    /^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY);
  if (route === "GET setup") {
    const required = !(await sql("SELECT 1 FROM users LIMIT 1").first());
    return json({ required, enabled: !!(enabled && required) });
  }
  let p = {};
  if (method === "POST" || method === "PUT") {
    check(Number(req.headers.get("content-length")) <= 16384, 413);
    check(req.headers.get("content-type")?.startsWith("application/json"));
    p = await req.json().catch(() => null);
    check(p && typeof p === "object" && !Array.isArray(p));
  }
  const email = typeof p.email === "string" ? p.email.trim().toLowerCase() : "";
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  if (route === "POST setup") {
    await limit("setup:" + ip);
    check(
      enabled &&
        typeof p.setup_key === "string" &&
        equal(p.setup_key, env.SUZUME_SETUP_KEY),
      403,
    );
    check(validEmail(email));
    const id = crypto.randomUUID();
    const result = await sql(
      "INSERT INTO users(id,email,password,role,manager,created_at) SELECT ?,?,?,'administrator',1,? WHERE NOT EXISTS(SELECT 1 FROM users)",
      id,
      email,
      await password(p.password),
      date,
    ).run();
    check(result.meta.changes, 409, "初期設定済みです。");
    await audit(id, "setup").run();
    return json({ required: false, enabled: false });
  }
  if (route === "POST accept") {
    await limit("accept:" + ip, 20);
    check(typeof p.token === "string");
    const hash = await digest(p.token);
    const id = crypto.randomUUID();
    const invitation = await sql(
      "SELECT email,role FROM invitations WHERE digest=? AND expires_at>?",
      hash,
      date,
    ).first();
    check(invitation, 410, "招待が無効か期限切れです。");
    const [insert] = await db.batch([
      sql(
        "INSERT OR IGNORE INTO users(id,email,password,role,created_at) SELECT ?,email,?,role,? FROM invitations WHERE digest=? AND expires_at>?",
        id,
        await password(p.password),
        date,
        hash,
        date,
      ),
      sql(
        "DELETE FROM invitations WHERE digest=? AND EXISTS(SELECT 1 FROM users WHERE id=?)",
        hash,
        id,
      ),
    ]);
    check(insert.meta.changes, 409);
    await audit(id, "invite_accept", invitation.email).run();
    return json({ accepted: true });
  }
  if (route === "POST login") {
    await limit("login:" + ip, 20);
    await limit("login-email:" + email);
    const u = await sql("SELECT * FROM users WHERE email=?", email).first();
    const valid = await verify(p.password, u?.password ?? "dummy.dummy");
    if (!valid || !u?.active) {
      await audit(u?.id ?? null, "login", null, null, null, "failure").run();
      check(false, 401, "認証に失敗しました。");
    }
    const challenge = token();
    await db.batch([
      sql(
        "INSERT INTO challenges VALUES(?,?,?,NULL,?)",
        await digest(challenge),
        u.id,
        u.revision,
        now + 300000,
      ),
      audit(u.id, "login", u.id, null, null, "password_ok"),
    ]);
    return json({
      challenge_id: challenge,
      expires_in: 300,
      requires_2fa: true,
      enrollment_required: !u.totp,
    });
  }
  if (
    ["POST 2fa/enroll", "POST 2fa/confirm", "POST 2fa/verify"].includes(route)
  ) {
    check(typeof p.challenge_id === "string");
    const hash = await digest(p.challenge_id);
    const u = await sql(
      "SELECT u.*,c.pending FROM challenges c JOIN users u ON u.id=c.uid AND u.revision=c.revision WHERE c.digest=? AND c.expires>? AND u.active=1",
      hash,
      now,
    ).first();
    check(u, 401, "認証をやり直してください。");
    await limit("otp:" + u.id);
    if (path === "2fa/enroll") {
      check(!u.totp, 409);
      const totp = otp(u.email);
      const enc = await seal(env, totp.secret.base32, u.id);
      const saved = await sql(
        "UPDATE challenges SET pending=? WHERE digest=? AND pending IS NULL",
        enc,
        hash,
      ).run();
      check(saved.meta.changes, 409);
      return json({
        otpauth_uri: totp.toString(),
        secret_base32: totp.secret.base32,
        expires_in: 300,
      });
    }
    const enroll = path === "2fa/confirm";
    const secret = enroll ? u.pending : u.totp;
    check(secret && (!enroll || !u.totp), 409);
    const action = enroll ? "2fa_confirm" : "2fa_verify";
    if (
      !/^\d{6}$/.test(p.code) ||
      otp(u.email, await open(env, secret, u.id)).validate({
        token: String(p.code),
        window: 1,
      }) === null
    ) {
      await audit(u.id, action, u.id, null, null, "failure").run();
      check(false, 401, "認証コードを確認してください。");
    }
    const access = token();
    const [used, changed, issued] = await db.batch([
      sql("DELETE FROM challenges WHERE digest=? AND expires>?", hash, now),
      sql(
        "UPDATE users SET totp=?, last_login=? WHERE id=? AND active=1 AND revision=? AND changes()=1 AND totp IS ?",
        secret,
        date,
        u.id,
        u.revision,
        u.totp,
      ),
      sql(
        "INSERT INTO sessions SELECT ?,id,revision,? FROM users WHERE id=? AND changes()=1",
        await digest(access),
        now + 3600000,
        u.id,
      ),
    ]);
    check(
      used.meta.changes && changed.meta.changes && issued.meta.changes,
      401,
    );
    await audit(u.id, action).run();
    return json({
      access_token: access,
      refresh_token: access,
      expires_in: 3600,
    });
  }
  const bearer = req.headers
    .get("Authorization")
    ?.match(/^Bearer ([\w-]{43})$/)?.[1];
  const raw = ["POST logout","POST refresh"].includes(route) ? p.refresh_token : bearer;
  check(typeof raw === "string", 401, "再ログインしてください。");
  const hash = await digest(raw);
  const u = await sql(
    "SELECT u.*,r.grants,s.expires FROM sessions s JOIN users u ON s.uid=u.id AND u.revision=s.revision JOIN roles r ON r.name=u.role WHERE s.digest=? AND s.expires>? AND u.active=1",
    hash,
    now,
  ).first();
  check(u, 401, "再ログインしてください。");
  if (route === "POST refresh") return json({access_token:raw,refresh_token:raw,expires_in:Math.ceil((u.expires-now)/1000)});
  if (route === "POST logout") {
    await db.batch([
      sql("DELETE FROM sessions WHERE digest=?", hash),
      audit(u.id, "logout"),
    ]);
    return json({ revoked: true });
  }
  if (route === "GET me")
    return json({
      id: u.id,
      email: u.email,
      role: builtins.includes(u.role) ? u.role : "viewer",
      permissions: u.manager ? ["manage_users"] : [],
      is_active: true,
      totp_enabled: !!u.totp,
    });
  if (route === "POST password" || route === "POST 2fa/reset") {
    await limit("password:" + u.id, 3);
    const reset = path === "2fa/reset";
    check(
      await verify(reset ? p.password : p.current_password, u.password),
      403,
    );
    if (reset)
      check(
        u.totp &&
          /^\d{6}$/.test(p.code) &&
          otp(u.email, await open(env, u.totp, u.id)).validate({
            token: String(p.code),
            window: 1,
          }) !== null,
        403,
      );
    const result = await sql(
      "UPDATE users SET password=?,totp=?,revision=revision+1 WHERE id=? AND revision=?",
      reset ? u.password : await password(p.new_password),
      reset ? null : u.totp,
      u.id,
      u.revision,
    ).run();
    check(result.meta.changes, 409);
    await audit(u.id, reset ? "2fa_reset" : "password_change").run();
    return json({ changed: true, sessions_revoked: true });
  }
  return json(
    await operations({
      env,
      route,
      path,
      method,
      db,
      sql,
      audit,
      limit,
      u,
      grants,
      builtins,
      catalog,
      p,
      email,
      validEmail,
      url,
      now,
      date,
    }),
  );
}

export default {
  async fetch(req, env) {
    try {
      return await dispatch(req, env);
    } catch (e) {
      if (e instanceof Response) return e;
      return Response.json(
        {
          success: false,
          error: {
            code: "SERVER_ERROR",
            message: "操作に失敗しました。",
            request_id: crypto.randomUUID(),
          },
        },
        { status: 500 },
      );
    }
  },
  async scheduled(_, env) {
    const db = env.DB;
    await db.batch(
      ["sessions", "challenges", "attempts"]
        .map((table) =>
          db
            .prepare("DELETE FROM " + table + " WHERE expires<=?")
            .bind(Date.now()),
        )
        .concat(
          db.prepare(
            "DELETE FROM audit WHERE julianday(created_at)<julianday('now')-(SELECT nullif(days,0) FROM policy)",
          ),
        ),
    );
  },
};
