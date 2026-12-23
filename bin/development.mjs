import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { parseEnv } from "node:util";
import { createInterface } from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { init } from "./init.mjs";

export function validate(root, api) {
  if (
    !/^\d+$/.test(root.SUZUME_PORT) ||
    +root.SUZUME_PORT < 1 ||
    +root.SUZUME_PORT > 65535
  )
    throw Error("Invalid SUZUME_PORT");
  const keys = [
    api.JWT_SIGNING_KEY,
    api.TOTP_ENCRYPTION_KEY,
    api.SUZUME_SETUP_KEY,
    root.POSTGRES_PASSWORD,
  ];
  if (
    keys.some((k) => !k || !/^[a-f0-9]{64}$/i.test(k)) ||
    new Set(keys).size !== 4
  )
    throw Error("Expected four distinct 32-byte hex keys in .env and api/.env");
  if (
    api.DATABASE_URL !== database(root.POSTGRES_PASSWORD) ||
    api.APP_ENV !== "development" ||
    api.PORT !== "8080"
  )
    throw Error("Check DATABASE_URL, APP_ENV and PORT in api/.env");
}
function database(password) {
  return "postgres://suzume:" + password + "@db:5432/suzume";
}
export async function development(command, args) {
  const configOnly = command === "setup" && args.includes("--config-only");
  if (configOnly) args = args.filter((x) => x !== "--config-only");
  if (args.length > 1) throw Error("Usage: suzume setup|dev [directory]");
  const cwd = resolve(args[0] ?? "suzume-app");
  const envFile = join(cwd, ".env");
  const apiFile = join(cwd, "api/.env");
  const initial = command === "setup" && !existsSync(cwd);
  if (initial) {
    let port = "5173";
    if (process.stdin.isTTY) {
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        port = (await rl.question("管理画面のポート [5173] ")).trim() || port;
        if (!/^\d+$/.test(port) || +port < 1 || +port > 65535)
          throw Error("Invalid port");
        if (
          !/^y(es)?$/i.test(
            (
              await rl.question(
                "Docker Compose でローカル PostgreSQL と開発環境を作成しますか？ [y/N] ",
              )
            ).trim(),
          )
        )
          return;
      } finally {
        rl.close();
      }
    }
    init([cwd, "--project", "--language", "rust"]);
    const password = randomBytes(32).toString("hex");
    writeFileSync(
      envFile,
      "SUZUME_PORT=" +
        port +
        "\nPOSTGRES_PASSWORD=" +
        password +
        "\nCOMPOSE_PROJECT_NAME=suzume-" +
        randomBytes(6).toString("hex") +
        "\n",
      { flag: "wx", mode: 0o600 },
    );
    writeFileSync(
      apiFile,
      readFileSync(apiFile, "utf8").replace(
        /^DATABASE_URL=$/m,
        "DATABASE_URL=" + database(password),
      ),
    );
  }
  if (!existsSync(envFile) || !existsSync(apiFile))
    throw Error(
      "Run suzume setup in a new directory. Existing files are preserved.",
    );
  const root = parseEnv(readFileSync(envFile, "utf8"));
  validate(root, parseEnv(readFileSync(apiFile, "utf8")));
  function compose(...params) {
    const result = spawnSync(
      "docker",
      ["compose", "-f", "compose.yaml", ...params],
      { cwd, env: { ...process.env, ...root }, stdio: "inherit" },
    );
    if (result.error) throw result.error;
    if (result.status !== 0)
      throw Error(
        "Docker Compose failed. Check Docker and the configuration above.",
      );
  }
  compose("config", "--quiet");
  if (configOnly) return;
  if (command === "setup") {
    compose("up", "-d", "--wait", "db");
    compose("run", "--rm", "api", "cargo", "run", "--locked", "--", "migrate");
    console.log(
      "DB 接続・移行完了。初期キーは " +
        apiFile +
        " の SUZUME_SETUP_KEY を確認してください。",
    );
  } else {
    console.log("http://127.0.0.1:" + root.SUZUME_PORT + "/");
    compose("up", "--abort-on-container-exit");
  }
}
