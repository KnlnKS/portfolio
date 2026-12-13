import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

const APP = "virtual:app";
const HYDRATE = "/src/hydrate.ts";

const app = (): Plugin => ({
  load: {
    filter: { id: new RegExp(`^\0${APP}$`, "u") },
    handler() {
      const url =
        this.environment.mode === "dev"
          ? JSON.stringify(HYDRATE)
          : `import.meta.ROLLUP_FILE_URL_${this.emitFile({ id: HYDRATE, preserveSignature: "exports-only", type: "chunk" })}`;
      return `export const url = ${url};\nexport const load = () => import(/* @vite-ignore */ url);`;
    },
  },
  name: "app",
  resolveId: {
    filter: { id: new RegExp(`^${APP}$`, "u") },
    handler: () => `\0${APP}`,
  },
});

export default defineConfig({
  build: { modulePreload: false, outDir: "dist/client" },
  plugins: [
    app(),
    plugin({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" }),
  ],
  ssr: { noExternal: ["@portfolio/core"] },
});
