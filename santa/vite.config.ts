import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Separate from the app's own build. Packages come from the repo's node_modules.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "/santa/",
  esbuild: { jsx: "automatic" },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { host: "127.0.0.1", port: 5193, strictPort: true, fs: { allow: [".."] } },
});
