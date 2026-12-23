import { spawnSync } from "node:child_process";
const build = spawnSync("npm", ["run", "build", "--prefix", ".."], {
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_PUBLIC_DEMO: "false",
    VITE_API_URL: "",
    VITE_WORKERS: "true",
  },
});
if (build.status !== 0) process.exit(1);
