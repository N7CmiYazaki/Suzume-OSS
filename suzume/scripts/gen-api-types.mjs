#!/usr/bin/env node
/* OpenAPI (utoipa出力) → TypeScript 型生成 (仕様書 §17)
    usage: node scripts/gen-api-types.mjs
   再生成: cargo run --manifest-path api/Cargo.toml -- openapi > api/openapi.json && node scripts/gen-api-types.mjs */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const doc = JSON.parse(readFileSync(resolve(root, "api/openapi.json"), "utf8"));
const schemas = doc.components?.schemas ?? {};

function tsType(schema, indent = "") {
  if (!schema) return "unknown";
  if (schema.$ref) return schema.$ref.split("/").pop();
  if (schema.allOf) return schema.allOf.map((s) => `(${tsType(s, indent)})`).join(" & ");
  if (Array.isArray(schema.type)) {
    return schema.type
      .map((type) => tsType({ ...schema, type }, indent))
      .join(" | ");
  }
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (schema.oneOf) return schema.oneOf.map((s) => tsType(s, indent)).join(" | ");
  if (schema.type === "array") return `${tsType(schema.items, indent)}[]`;
  if (schema.type === "object" || schema.properties) {
    const required = new Set(schema.required ?? []);
    const props = Object.entries(schema.properties ?? {}).map(([name, sub]) => {
      const opt = required.has(name) ? "" : "?";
      const nullable = sub.nullable ? " | null" : "";
      return `${indent}  ${JSON.stringify(name)}${opt}: ${tsType(sub, indent + "  ")}${nullable};`;
    });
    return props.length ? `{\n${props.join("\n")}\n${indent}}` : "Record<string, unknown>";
  }
  if (schema.type === "integer" || schema.type === "number") return "number";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "string") return "string";
  if (schema.type === "null") return "null";
  return "unknown";
}

const lines = [
  "/* AUTO-GENERATED — 手動編集禁止 (仕様書 §17.2)",
  " * Source: api/openapi.json (utoipa / Rust API が正)",
  " * Regenerate: node scripts/gen-api-types.mjs */",
  "",
];
for (const [name, schema] of Object.entries(schemas)) {
  lines.push(`export type ${name} = ${tsType(schema)};`, "");
}

// paths → operation map
lines.push("export interface ApiOperations {");
for (const [path, methods] of Object.entries(doc.paths ?? {})) {
  for (const [method, op] of Object.entries(methods)) {
    if (!op.operationId) continue;
    const reqRef = op.requestBody?.content?.["application/json"]?.schema?.$ref;
    const okRes = op.responses?.["200"] ?? op.responses?.["201"];
    const resRef = okRes?.content?.["application/json"]?.schema?.$ref;
    const req = reqRef ? reqRef.split("/").pop() : "undefined";
    const res = resRef ? resRef.split("/").pop() : "unknown";
    lines.push(`  ${op.operationId}: { method: "${method.toUpperCase()}"; path: "${path}"; request: ${req}; response: ${res}; secure: ${Boolean(op.security)} };`);
  }
}
lines.push("}", "");

const out = resolve(root, "src/generated/api-types.ts");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join("\n"));
console.log(`generated ${out} (${Object.keys(schemas).length} schemas)`);