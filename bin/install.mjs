import { rmSync, writeFileSync } from "node:fs";
import { normalizeLanguage, preference } from "./language.mjs";

const requested = process.env.SUZUME_LANGUAGE?.trim();
try {
  if (requested) writeFileSync(preference, normalizeLanguage(requested) + "\n");
  else rmSync(preference, { force: true });
} catch (error) {
  console.error(`suzume: ${error.message}`);
  process.exitCode = 1;
}
