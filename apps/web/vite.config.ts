import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

import { DEV_PORT } from "./src/data.ts";

export default defineConfig({
  build: { outDir: "dist/client" },
  plugins: [plugin({ entry: "/src/entry.server.ts" })],
  // The dev server renders pages itself and reads the snapshot back over
  // HTTP, so it has to know its own address.
  server: { port: DEV_PORT, strictPort: true },
  ssr: { noExternal: ["@portfolio/core"] },
});
