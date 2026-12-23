import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./worker.js" with { type: "cf-worker" };
export default defineConfig({
  worker: {
    name: "suzume-console",
    entrypoint,
    compatibilityDate: "2026-12-21",
    assets: { runWorkerFirst: ["/api/*"] },
    env: {
      DB: bindings.d1({
        name: "suzume-console",
        id: process.env.SUZUME_D1_ID || "00000000-0000-0000-0000-000000000000",
      }),
      ENCRYPTION_KEY: bindings.secret(),
      SUZUME_SETUP_KEY: bindings.secret(),
      ...(process.env.SUZUME_EMAIL === "1"
        ? {
            RESEND_API_KEY: bindings.secret(),
            MAIL_FROM: bindings.secret(),
            CONSOLE_URL: bindings.secret(),
          }
        : {}),
    },
    triggers: [triggers.scheduled({ schedule: "12 2 * * *" })],
  },
});
