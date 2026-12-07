#!/usr/bin/env node
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import sirv from "sirv";

const port = Number(process.env.PORT ?? 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT must be an integer between 1 and 65535.");
  process.exit(1);
}

const assets = fileURLToPath(new URL("../suzume/dist/", import.meta.url));
const serve = sirv(assets);
const server = createServer((request, response) => {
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
