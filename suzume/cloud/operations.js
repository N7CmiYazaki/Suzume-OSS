import { check, token, digest } from "./security.js";
const snapshot = (u) => ({
  role: u.role,
  manager: !!u.manager,
  active: !!u.active,
});
const pageOf = (rows, n) => ({ rows: rows.slice(0, n), more: rows.length > n });
const decode = (row) => ({
  ...row,
  before_state: JSON.parse(row.before_state),
  after_state: JSON.parse(row.after_state),
});
export async function operations(c) {
  const {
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
  } = c;
  const get = (k) => url.searchParams.get(k) || "";
  const permit = (key) =>
    check(grants(u).includes(key), 403, "権限がありません。");
  const log = (action, ...args) => audit(u.id, action, ...args);
  const page = Number(get("page"));
  check(Number.isSafeInteger(page) && page >= 0);
  if (route === "GET console") {
    const roles = (await sql("SELECT * FROM roles ORDER BY rowid").all())
      .results;
    return {
      persistent: true,
      role: u.role,
      effective: grants(u),
      catalog,
      roles: roles.map((r) => ({ ...r, grants: JSON.parse(r.grants) })),
      days: (await sql("SELECT days FROM policy").first()).days,
    };
  }
  if (route === "PUT roles") {
    permit("manage_users");
    const name = p.name;
    check(
      typeof name === "string" &&
        name.length > 0 &&
        name.length <= 80 &&
        name.trim() === name &&
        !builtins.includes(name.toLowerCase()) &&
        Array.isArray(p.grants) &&
        p.grants.every((k) => catalog.includes(k)),
    );
    const old = await sql(
      "SELECT grants FROM roles WHERE name=?",
      name,
    ).first();
    const next = [...new Set(p.grants)];
    await db.batch([
      sql(
        "INSERT INTO roles VALUES(?,?) ON CONFLICT(name) DO UPDATE SET grants=excluded.grants",
        name,
        JSON.stringify(next),
      ),
      log("role_save", name, old ? JSON.parse(old.grants) : null, next),
    ]);
    return { saved: true };
  }
  if (route === "GET directory") {
    permit("users.read");
    const order =
      new Map([
        ["recent", "last_login DESC"],
        ["role", "role,email"],
        ["desc", "email DESC"],
      ]).get(get("sort")) || "email";
    const rows = (
      await sql(
        `SELECT id,email,role,manager,active is_active,totp IS NOT NULL totp_enabled,created_at,last_login,grants,
 (SELECT count(*) FROM sessions WHERE uid=u.id AND revision=u.revision AND expires>?) sessions
 FROM users u JOIN roles r ON u.role=r.name WHERE (instr(lower(email),lower(?)) OR instr(id,?))
 AND (?='' OR role=?) AND (?='' OR active=(?='active')) AND (?='' OR (totp IS NOT NULL)=(?='enrolled'))
 ORDER BY ${order},id LIMIT 26 OFFSET ?`,
        now,
        get("q"),
        get("q"),
        get("role"),
        get("role"),
        get("status"),
        get("status"),
        get("totp"),
        get("totp"),
        page * 25,
      ).all()
    ).results;
    return pageOf(
      rows.map((row) => ({
        ...row,
        effective: grants(row),
        is_active: !!row.is_active,
        totp_enabled: !!row.totp_enabled,
      })),
      25,
    );
  }
  if (method === "PUT" && path.startsWith("directory/")) {
    const id = path.slice(10);
    check(id !== u.id, 403);
    if (p.active === false) permit("users.delete");
    if (p.active !== false || p.role !== undefined || p.manager !== undefined)
      permit("users.update");
    const old = await sql(
      "SELECT role,manager,active,revision FROM users WHERE id=?",
      id,
    ).first();
    check(old, 404);
    const role = p.role ?? old.role;
    const basic = (r) => ["viewer", "editor"].includes(r);
    check(
      u.manager || (basic(old.role) && basic(role) && p.manager === undefined),
      403,
    );
    check(
      typeof role === "string" &&
        (await sql("SELECT 1 FROM roles WHERE name=?", role).first()),
    );
    const active = p.active ?? !!old.active,
      manager = role === "administrator" ? (p.manager ?? !!old.manager) : false;
    check(typeof manager === "boolean" && typeof active === "boolean");
    const updated = await sql(
      "UPDATE users SET role=?,manager=?,active=?,revision=revision+? WHERE id=? AND revision=? AND role=? AND manager=?",
      role,
      +manager,
      +active,
      +!active,
      id,
      old.revision,
      old.role,
      old.manager,
    ).run();
    check(updated.meta.changes, 409);
    await log("user_update", id, snapshot(old), {
      role,
      active,
      manager,
    }).run();
    return { saved: true };
  }
  if (route === "GET dashboard") {
    permit("users.read");
    const [stats, trend] = await db.batch([
      sql(
        "SELECT count(*) total,sum(active) active,count(totp) enrolled,sum(role='administrator') admins,max(last_login) last,(SELECT count(*) FROM sessions s JOIN users u ON s.uid=u.id AND u.revision=s.revision WHERE s.expires>?) sessions FROM users",
        now,
      ),
      sql(`WITH RECURSIVE days(d) AS (SELECT date('now','-6 days') UNION ALL SELECT date(d,'+1 day') FROM days WHERE d<date('now'))
 SELECT d day, count(*) FILTER(WHERE result='success') ok,count(*) FILTER(WHERE result='failure') failed FROM days LEFT JOIN audit ON created_at>=d AND created_at<date(d,'+1 day') AND action IN ('login','2fa_confirm','2fa_verify') GROUP BY d ORDER BY d`),
    ]);
    return { ...stats.results[0], trend: trend.results, storage: "D1" };
  }
  if (route === "GET history")
    return (
      await sql(
        "SELECT action,result,created_at FROM audit WHERE user_id=? AND action IN ('login','2fa_verify','2fa_confirm','password_change','2fa_reset') ORDER BY created_at DESC LIMIT 50",
        u.id,
      ).all()
    ).results;
  if (route === "GET audit") {
    permit("audit.read");
    const rows = (
      await sql(
        `SELECT a.*,b.email actor,t.email target_email FROM audit a LEFT JOIN users b ON b.id=a.user_id LEFT JOIN users t ON t.id=a.target
 WHERE instr(lower(coalesce(b.email,'')||coalesce(a.user_id,'')),lower(?)) AND instr(lower(coalesce(t.email,'')||coalesce(target,'')),lower(?))
 AND instr(lower(action),lower(?)) AND a.created_at>=? AND a.created_at<? ORDER BY a.created_at DESC,a.id DESC LIMIT 51 OFFSET ?`,
        get("actor"),
        get("target"),
        get("action"),
        get("from"),
        get("until") || "9999",
        page * 50,
      ).all()
    ).results;
    return pageOf(rows.map(decode), 50);
  }
  if (route === "PUT retention") {
    permit("manage_users");
    check(Number.isInteger(p.days) && p.days >= 0 && p.days <= 3650);
    const old = await sql("SELECT days FROM policy").first();
    await db.batch([
      sql("UPDATE policy SET days=?", p.days),
      log("retention", "audit", old.days, p.days),
      sql(
        "DELETE FROM audit WHERE julianday(created_at)<julianday('now')-nullif(?,0)",
        p.days,
      ),
    ]);
    return { saved: true };
  }
  if (path === "invitations" || path.startsWith("invitations/")) {
    permit("users.create");
    if (route === "GET invitations")
      return (
        await sql(
          "SELECT id,email,role,expires_at FROM invitations ORDER BY expires_at DESC",
        ).all()
      ).results;
    if (method === "DELETE") {
      const row = await sql(
        "DELETE FROM invitations WHERE id=? RETURNING email",
        path.slice(12),
      ).first();
      check(row, 404);
      await log("invite_cancel", row.email).run();
      return { cancelled: true };
    }
    if (route === "POST invitations") {
      await limit("invite:" + u.id, 20);
      check(validEmail(email) && ["viewer", "editor"].includes(p.role));
      check(
        !(await sql("SELECT 1 FROM users WHERE email=?", email).first()),
        409,
      );
      const dev =
        env.LOCAL_TEST === "1" &&
        ["localhost", "127.0.0.1"].includes(url.hostname);
      check(
        dev ||
          (env.RESEND_API_KEY &&
            env.MAIL_FROM &&
            env.CONSOLE_URL?.startsWith("https://")),
        503,
        "招待メールの設定を確認してください。",
      );
      const old = await sql(
        "SELECT * FROM invitations WHERE email=?",
        email,
      ).first();
      check(p.id ? old && p.id === old.id && p.role === old.role : !old, 409);
      const id = old?.id ?? crypto.randomUUID(),
        key = token(),
        hash = await digest(key),
        expires = new Date(now + 86400000).toISOString();
      const result = await (
        old
          ? sql(
              "UPDATE invitations SET digest=?,expires_at=? WHERE id=? AND digest=?",
              hash,
              expires,
              id,
              old.digest,
            )
          : sql(
              "INSERT OR IGNORE INTO invitations VALUES(?,?,?,?,?)",
              id,
              email,
              p.role,
              hash,
              expires,
            )
      ).run();
      check(result.meta.changes, 409);
      const link = "#/accept?token=" + key;
      if (!dev) {
        const sent = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: env.MAIL_FROM,
            to: [email],
            subject: "Suzume への招待",
            text:
              "24時間以内にパスワードを設定してください。\n" +
              env.CONSOLE_URL +
              link,
          }),
        }).catch(() => null);
        if (!sent?.ok) {
          await (
            old
              ? sql(
                  "UPDATE invitations SET digest=?,expires_at=? WHERE digest=?",
                  old.digest,
                  old.expires_at,
                  hash,
                )
              : sql("DELETE FROM invitations WHERE digest=?", hash)
          ).run();
          check(false, 502, "メールの送信に失敗しました。");
        }
      }
      await log(old ? "invite_resend" : "invite_send", email, null, {
        role: p.role,
      }).run();
      return { link: dev ? link : null };
    }
  }
  check(false, 404);
}
