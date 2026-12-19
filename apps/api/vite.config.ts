import { defineConfig } from "vite";

/**
 * The production build (ADR 0022): src/index.ts becomes one ES module for Node, dist/index.js.
 * Packages from node_modules stay outside; `pnpm deploy --prod` installs them in the image.
 * Workspace packages export TypeScript source, so they must be bundled. Vite already does that for
 * linked packages; naming the shared package keeps it so even if it stops being linked.
 */
export default defineConfig({
  build: { ssr: "src/index.ts", outDir: "dist", target: "node26" },
  ssr: { noExternal: ["@stromblick/shared"] },
});
