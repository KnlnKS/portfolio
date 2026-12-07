import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig } from "vite";

export default defineConfig({
  build: { outDir: "dist/client" },
  plugins: [
    plugin({ entry: "/src/entry.server.ts", serverOutDir: "dist/server" }),
  ],
  ssr: { noExternal: ["@portfolio/core"] },
});
