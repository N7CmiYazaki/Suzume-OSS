import { DurableObject } from "cloudflare:workers";
import schema from "./schema.sql";
import consoleApi from "./worker.js";

// Only the prepared-statement operations used by the console are implemented.
function database(storage) {
  const sql = storage.sql;
  function prepare(query, args = []) {
    function run() {
      const results = sql.exec(query, ...args).toArray();
      const changes = sql.exec("SELECT changes() AS n").one().n;
      return { results, meta: { changes } };
    }
    return {
      bind: (...values) => prepare(query, values),
      first: () => sql.exec(query, ...args).toArray()[0] ?? null,
      all: () => ({ results: sql.exec(query, ...args).toArray() }),
      run,
    };
  }
  return {
    prepare,
    batch: statements => storage.transactionSync(() => statements.map(s => s.run())),
  };
}

export class SuzumeConsole extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.transactionSync(() => ctx.storage.sql.exec(schema).toArray());
    this.config = { ...env, DB: database(ctx.storage) };
  }
  fetch(request) {
    return consoleApi.fetch(request, this.config);
  }
  cleanup() {
    return consoleApi.scheduled(null, this.config);
  }
}

const consoleStub = env => env.CONSOLE.getByName("suzume-console");
export default {
  fetch(request, env) {
    return consoleStub(env).fetch(request);
  },
  scheduled(_, env) {
    return consoleStub(env).cleanup();
  },
};
