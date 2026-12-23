import { randomBytes } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { installedLanguage, languages, normalizeLanguage } from "./language.mjs";

const consoleSource = new URL("../suzume/", import.meta.url);
const rust = new URL("api/", consoleSource);
const projectDocs = new URL("../templates/console/", import.meta.url);
const templates = new URL("../templates/api/", import.meta.url);
const rustFiles = ["Cargo.lock", "Cargo.toml", ".env.example", "Procfile", "README.md", "migrations", "src", "tests"];

const consoleFiles = [
  "playwright.config.ts", "e2e",
  ".env.example", "index.html", "package.json", "package-lock.json",
  "tsconfig.json", "vite.config.ts", "scripts", "src", "public",
];

export function init(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      language: { type: "string", short: "l" },
      project: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(`Usage: suzume init [directory] [--project] [--language <${languages}>]`);
    return;
  }
  if (positionals.length > 1) throw new Error("Specify only one destination directory.");
  const language = normalizeLanguage(values.language ?? installedLanguage());
  const target = resolve(positionals[0] ?? (values.project ? "suzume-app" : "suzume-api"));
  mkdirSync(target);
  try {
    cpSync(fileURLToPath(new URL("../LICENSE", import.meta.url)), join(target, "LICENSE"));
    if (values.project) {
      if(language==="rust")cpSync(fileURLToPath(new URL("compose.yaml",consoleSource)),join(target,"compose.yaml"));
      if (language === "rust") {
        mkdirSync(join(target,"cloud"));
        for (const file of ["README.md", "cloudflare.config.ts", "durable.js", "guard.mjs", "operations.js", "package-lock.json", "package.json", "prepare.mjs", "schema.sql", "security.js", "test.js", "vite.config.js", "worker.js"]) {
          cpSync(fileURLToPath(new URL("cloud/"+file,consoleSource)),join(target,"cloud",file));
        }
      }
      for (const file of consoleFiles) {
        cpSync(fileURLToPath(new URL(file, consoleSource)), join(target, file), { recursive: true });
      }
      cpSync(fileURLToPath(new URL("README.md", projectDocs)), join(target, "README.md"));
      cpSync(fileURLToPath(new URL("gitignore", projectDocs)), join(target, ".gitignore"));
      mkdirSync(join(target, "docs"));
      cpSync(fileURLToPath(new URL("../docs/suzume-ui-v2.0.md", import.meta.url)), join(target, "docs", "suzume-ui-v2.0.md"));
      if(language==="rust")cpSync(fileURLToPath(new URL("../docs/operations.md",import.meta.url)),join(target,"docs","operations.md"));
    }
    copyApi(language, values.project ? join(target, "api") : target);
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    throw error;
  }
  console.log(values.project ? `Created Suzume project with ${language} API in ${target}` : `Created ${language} API in ${target}`);
  console.log(`See ${join(target, "README.md")} for startup instructions.`);
}

function copyApi(language, target) {
  if (language === "rust") {
    mkdirSync(target, { recursive: true });
    for (const file of rustFiles) {
      cpSync(fileURLToPath(new URL(file, rust)), join(target, file), { recursive: true });
    }
    const keys = ["JWT_SIGNING_KEY", "TOTP_ENCRYPTION_KEY", "SUZUME_SETUP_KEY"];
    const env = readFileSync(new URL(".env.example", rust), "utf8").replace(
      /^(JWT_SIGNING_KEY|TOTP_ENCRYPTION_KEY|SUZUME_SETUP_KEY)=$/gm, (_line, key) => `${key}=${randomBytes(32).toString("hex")}`,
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
}
