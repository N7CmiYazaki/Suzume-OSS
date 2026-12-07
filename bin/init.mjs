import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { installedLanguage, languages, normalizeLanguage } from "./language.mjs";

const rust = new URL("../suzume/api/", import.meta.url);
const templates = new URL("../templates/api/", import.meta.url);
const rustFiles = ["Cargo.lock", "Cargo.toml", ".env.example", "Procfile", "README.md", "migrations", "src", "tests"];

export function initApi(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { language: { type: "string", short: "l" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    console.log(`Usage: suzume init [directory] [--language <${languages}>]`);
    return;
  }
  if (positionals.length > 1) throw new Error("Specify only one API directory.");
  const language = normalizeLanguage(values.language ?? installedLanguage());
  const target = resolve(positionals[0] ?? "suzume-api");
  mkdirSync(target);
  try {
    if (language === "rust") {
      for (const file of rustFiles) {
        cpSync(fileURLToPath(new URL(file, rust)), join(target, file), { recursive: true });
      }
      const keys = ["JWT_SIGNING_KEY", "TOTP_ENCRYPTION_KEY"];
      const env = readFileSync(new URL(".env.example", rust), "utf8").replace(
        /^(JWT_SIGNING_KEY|TOTP_ENCRYPTION_KEY)=$/gm, (_line, key) => `${key}=${randomBytes(32).toString("hex")}`,
      );
      if (keys.some((key) => !new RegExp(`^${key}=[a-f0-9]{64}$`, "m").test(env))) {
        throw new Error("The Rust API template is missing development key settings.");
      }
      writeFileSync(join(target, ".env"), env, { mode: 0o600, flag: "wx" });
      writeFileSync(join(target, ".gitignore"), ".env\n.env.*\n!.env.example\n/target/\n");
    } else {
      cpSync(fileURLToPath(new URL(`${language}/`, templates)), target, { recursive: true });
      if (language === "cpp") writeFileSync(join(target, ".gitignore"), "/build/\n");
    }
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    throw error;
  }
  console.log(`Created ${language} API in ${target}`);
  console.log(`See ${join(target, "README.md")} for startup instructions.`);
}
