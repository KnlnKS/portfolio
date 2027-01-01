import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

import { iconStyles } from "./icons.ts";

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
      return `const url = ${url};\nexport const load = () => import(/* @vite-ignore */ url);`;
    },
  },
  name: "app",
  resolveId: {
    filter: { id: new RegExp(`^${APP}$`, "u") },
    handler: () => `\0${APP}`,
  },
});

const icons = (): Plugin => ({
  name: "icons",
  enforce: "pre",
  transform: {
    filter: { id: /\/src\/styles\.css$/u },
    handler: (css) => `${css}\n${iconStyles}`,
  },
});

const inlineCss = (): Plugin => ({
  apply: "build",
  name: "inline-css",
  transformIndexHtml: {
    handler: (html, { bundle = {} }) => {
      let inlined = html;
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === "asset" && name.endsWith(".css")) {
          inlined = inlined.replace(
            new RegExp(`<link rel="stylesheet"[^>]*href="/${name}"[^>]*>`, "u"),
            () => `<style>${String(file.source)}</style>`
          );
          Reflect.deleteProperty(bundle, name);
        }
      }
      return inlined;
    },
    order: "post",
  },
});

export default defineConfig({
  build: { modulePreload: false, outDir: "dist/client" },
  plugins: [
    app(),
    icons(),
    inlineCss(),
    plugin({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" }),
  ],
});
