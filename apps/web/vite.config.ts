import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const APP_URL = "virtual:app-url";
const APP = "/src/hydrate.ts";

const appUrl = (): Plugin => ({
  load: {
    filter: { id: new RegExp(`^\0${APP_URL}$`, "u") },
    handler() {
      if (this.environment.mode === "dev") {
        return `export default ${JSON.stringify(APP)}`;
      }
      const ref = this.emitFile({ id: APP, type: "chunk" });
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`;
    },
  },
  name: "app-url",
  resolveId: {
    filter: { id: new RegExp(`^${APP_URL}$`, "u") },
    handler: () => `\0${APP_URL}`,
  },
});

export default defineConfig({
  build: { modulePreload: false, outDir: "dist/client" },
  plugins: [
    appUrl(),
    plugin({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" }),
  ],
  ssr: { noExternal: ["@portfolio/core"] },
});
