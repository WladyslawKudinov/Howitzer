import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Fonts stay files of their own: the page may only load from this app, and that excludes data: addresses.
  build: { assetsInlineLimit: 0, outDir: "dist", emptyOutDir: true, modulePreload: { polyfill: false } },
});
