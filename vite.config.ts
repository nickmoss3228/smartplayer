// defineConfig comes from vitest/config, not vite, so the `test` block below
// type-checks. It is vite's own defineConfig re-exported with the test field
// added — the build config is unaffected.
import { defineConfig, configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/**
 * Dev only: the furniture placement tool on /house-archicad (Room/PlacementEditor.tsx) saves the
 * developer's placements here. It accepts a POST of { pieces: { id: { x, z, rot } } } and writes it
 * to the one file it may write, src/components/Room/placement.archicad.json, which the room reads.
 * Not part of a build (apply: "serve").
 */
function devPlacement(): Plugin {
  const file = path.resolve(process.cwd(), "src/components/Room/placement.archicad.json");
  return {
    name: "dev-placement",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__dev/placement", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end("POST only");
          return;
        }
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          try {
            const data = JSON.parse(body) as { pieces?: Record<string, { x: number; z: number; rot: number }> };
            const pieces = data.pieces ?? {};
            for (const [id, v] of Object.entries(pieces)) {
              if (!/^[A-Za-z0-9_-]+$/.test(id) || ![v.x, v.z, v.rot].every((n) => typeof n === "number" && Number.isFinite(n))) {
                throw new Error(`bad entry: ${id}`);
              }
            }
            fs.writeFileSync(file, JSON.stringify({ pieces }, null, 2) + "\n");
            res.setHeader("Content-Type", "application/json");
            res.end('{"ok":true}');
          } catch (err) {
            res.statusCode = 400;
            res.end(String(err));
          }
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  // Fast Refresh is off under Vitest: in a jsdom test file the plugin treats
  // the module as browser code and injects an import of its /@react-refresh
  // dev-server runtime, which does not exist outside `vite dev`, so the suite
  // fails to load. Node-environment tests are unaffected either way (SSR).
  plugins: [react({ fastRefresh: !process.env.VITEST }), tailwindcss(), devPlacement()],
  test: {
    // backend/ is a separate package with its own runner: its tests are
    // written against node:test and run via `npm test` in backend/. Vitest
    // matches *.test.js anywhere outside node_modules, so without this it
    // collects them and reports "No test suite found" — a red suite that says
    // nothing about the code.
    exclude: [...configDefaults.exclude, "backend/**"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Split the third-party libraries out of the app bundle.
        //
        // Measured, so the tradeoff is on the record: this does NOT reduce
        // first-load weight. A cold homepage was 210kB of JS before and 211kB
        // after — three.js was already excluded, because the Room route is
        // lazy and Vite's automatic splitting handles that on its own. (The
        // "chunks larger than 500kB" build warning is about the Room chunk,
        // which no first paint ever fetches.)
        //
        // The win is purely caching: vendor code changes only on a dependency
        // upgrade, so a routine deploy invalidates the ~65kB app chunk instead
        // of the whole 210kB. That is worth having, but it is the only reason
        // this block exists — do not expect it to speed up a first visit.
        //
        // Grouped coarsely and by import path on purpose. Fine-grained
        // per-package chunks are where manualChunks goes wrong — split React
        // away from something that touches it at module-evaluation time and
        // you get an "undefined is not a function" only in the production
        // build. Anything not matched here stays with the app.
        manualChunks(id) {
          // Vite's __vitePreload helper is a tiny module shared by every
          // dynamic import, so the entry chunk always depends on it. Left
          // unassigned, Rollup is free to fold it into whichever chunk it
          // likes — it picked vendor-three, which made the entry statically
          // import all 880kB of three.js and preload it on the landing page.
          // Pinning it to its own chunk keeps that dependency weightless.
          if (id.includes("preload-helper")) return "vite-preload";

          if (!id.includes("node_modules")) return;

          // three + its React bindings — by far the largest, and only the
          // Room route needs it.
          if (
            id.includes("/three/") ||
            id.includes("@react-three/") ||
            id.includes("/three-stdlib/")
          ) {
            return "vendor-three";
          }

          // Audio engine. Slowed playback uses copies made on the server
          // (useSlowCopies), so there is no in-browser stretcher to bundle.
          if (id.includes("wavesurfer")) {
            return "vendor-audio";
          }

          if (id.includes("i18next")) return "vendor-i18n";
          if (id.includes("framer-motion")) return "vendor-motion";

          // React and everything that binds directly to its internals stay
          // together, so their evaluation order can never be interleaved.
          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("/scheduler/") ||
            id.includes("react-router") ||
            id.includes("react-redux") ||
            id.includes("@reduxjs/")
          ) {
            return "vendor-react";
          }
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
