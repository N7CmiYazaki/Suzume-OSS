import { readFileSync } from "node:fs";

export const preference = new URL("../.suzume-language", import.meta.url);
export const languages = "cpp, go, rust, js, ts";
const aliases = new Map([
  ["cpp", "cpp"], ["c++", "cpp"], ["go", "go"], ["rust", "rust"],
  ["js", "javascript"], ["javascript", "javascript"],
  ["ts", "typescript"], ["typescript", "typescript"], ["js/ts", "typescript"],
]);

export function normalizeLanguage(value) {
  const language = aliases.get(value.trim().toLowerCase());
  if (!language) throw new Error(`Unsupported API language "${value}". Choose ${languages}.`);
  return language;
}

export function installedLanguage() {
  try {
    return readFileSync(preference, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return "rust";
  }
}
