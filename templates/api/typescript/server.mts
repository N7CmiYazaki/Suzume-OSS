import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const routes = new Map<string, string>([["/health", "ok"], ["/ready", "ready"]]);
const server = createServer((request, response) => {
  const path = request.url?.split("?", 1)[0];
  const status = request.method === "GET" && path ? routes.get(path) : undefined;
  response.writeHead(status ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(status ? { status } : { error: "Not found" }));
});
server.listen(port, "127.0.0.1", () => {
  console.log(`Suzume API listening on http://127.0.0.1:${port}`);
});
