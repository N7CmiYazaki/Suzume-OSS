import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  preview: {
    allowedHosts: ["kotobuki-3c5cd9ccb776.herokuapp.com"],
    allowedHosts: ['console.mgtc.jp'],
  },
});
