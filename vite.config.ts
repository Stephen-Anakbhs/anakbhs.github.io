import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { glassStudioServer } from './scripts/glass-studio-server';
import { siteMedia } from "./scripts/site-media";

export default defineConfig({
  plugins: [react(), siteMedia(), glassStudioServer()],
  resolve: { alias: { "liquid-gl": fileURLToPath(new URL("./vendor/liquid-gl/liquidGL.js", import.meta.url)) } },
  // Keep the local upstream patch live instead of serving a stale prebundled copy.
  optimizeDeps: { exclude: ["liquid-glass-react", "liquid-gl"] },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
