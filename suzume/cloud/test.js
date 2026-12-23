import { Miniflare } from "miniflare";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import assert from "node:assert/strict";

const sqlite = !!process.env.SUZUME_SQLITE;
test("private console " + (sqlite ? "SQLite" : "D1"), async () => {
  const key = randomBytes(32).toString("hex");
  const mf = new Miniflare({
    modules: true,
    scriptPath: sqlite ? ".cloudflare/sqlite/index.js" : ".cloudflare/output/v1/workers/default/bundle/index.js",
    compatibilityDate: "2026-07-01",
    ...(sqlite ? { durableObjects: { CONSOLE: { className:"SuzumeConsole",useSQLite:true } } } : {d1Databases:["DB"]}),
    bindings: {
      SUZUME_SETUP_KEY: key,
      ENCRYPTION_KEY: randomBytes(32).toString("hex"),
      LOCAL_TEST: "1",
    },
    host: "127.0.0.1",
  });
  try {
    const db = sqlite ? null : await mf.getD1Database("DB");
    if(db) await db.batch(
      readFileSync("schema.sql", "utf8")
        .split(";")
        .filter((q) => q.trim())
        .map((q) => db.prepare(q)),
    );
    const root = (await mf.ready).origin;
    const api = root + "/api/v1/auth/";
    assert.equal((await fetch(api + "directory")).status, 401);
    assert.equal(
      (
        await fetch(api + "setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setup_key: "wrong" }),
        })
      ).status,
      403,
    );
    const run = spawn("npm", ["run", "test:e2e"], {
      cwd: "..",
      stdio: "inherit",
      env: { ...process.env, VITE_WORKERS: "true", SUZUME_SETUP_KEY: key, SUZUME_PROXY: root },
    });
    const [code] = await once(run, "exit");
    assert.equal(code, 0);
    assert.deepEqual(await (await fetch(api+"setup")).json(),{required:false,enabled:false});
    if(db) assert.equal(
      (await db.prepare("SELECT count(*) n FROM users").first()).n,
      2,
    );
  } finally {
    await mf.dispose();
  }
});
