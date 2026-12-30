import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { glassStudioServer } from './scripts/glass-studio-server';
import { siteMedia } from "./scripts/site-media";

export default defineConfig({
  plugins: [react(), siteMedia(), glassStudioServer()],
  // The oldest browsers the site is made for (early 2022). The fallbacks and prefixes the styles carry for them are kept.
  // An iPhone has to be named beside Safari, or what only it needs is dropped (-webkit-text-size-adjust: on its side it then
  // enlarges the text, and keeps it so when it stands upright again).
  build: { target: ["chrome99", "edge99", "firefox99", "safari15.4", "ios15.4"] },
  resolve: { alias: { "liquid-gl": fileURLToPath(new URL("./vendor/liquid-gl/liquidGL.js", import.meta.url)) } },
  // Keep the local upstream patch live instead of serving a stale prebundled copy.
  optimizeDeps: { exclude: ["liquid-glass-react", "liquid-gl"] },
  server: {
    host: "127.0.0.1",
    port: 5173
  }
});
