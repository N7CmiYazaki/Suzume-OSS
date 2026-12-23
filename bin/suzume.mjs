#!/usr/bin/env node
import { createServer, request as apiRequest } from "node:http";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { init } from "./init.mjs";
import { development } from "./development.mjs";

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "init") init(args);
  else if (command === "setup" || command === "dev") await development(command,args);
  else if (command === "--help" || command === "-h") {
    console.log("Usage: suzume setup|dev [directory] | suzume [serve] | suzume init [directory] [--project] [--language <cpp|go|rust|js|ts>]");
  } else if ((!command || command === "serve") && !args.length) serveConsole();
  else throw new Error("Unknown arguments. Run suzume --help.");
} catch (error) {
  console.error(`suzume: ${error.message}`);
  process.exitCode = 1;
}

function serveConsole() {
  const port = Number(process.env.PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const assets = fileURLToPath(new URL("../dist/", import.meta.url));
  const serve = sirv(assets);
  const server = createServer((request, response) => {
    if (request.url?.startsWith("/api/v1/auth/")) {
      const upstream = apiRequest({
        host: "127.0.0.1", port: 8080, method: request.method, path: request.url,
        headers: { "content-type": request.headers["content-type"] ?? "application/json",
          authorization: request.headers.authorization ?? "" },
        timeout: 15000,
      }, (result) => {
        response.writeHead(result.statusCode ?? 502, {
          "content-type": "application/json", "cache-control": "no-store",
        });
        result.pipe(response);
      });
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => {
        if (!response.headersSent) response.writeHead(502);
        response.end();
      });
      request.pipe(upstream);
      return;
    }
    serve(request, response, () => {
      response.writeHead(404);
      response.end("Not found");
    });
  });

  server.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Suzume is available at http://127.0.0.1:${port}/`);
  });
}
