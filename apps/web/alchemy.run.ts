import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "Portfolio",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* stack() {
    const site = yield* Cloudflare.Website.StaticSite("Site", {
      // `/` must reach the Worker rather than be answered with `index.html`.
      assets: { htmlHandling: "none" },
      command: "pnpm build",
      main: "./src/worker.ts",
      // The snapshot is gitignored, so the default input hash would miss it.
      memo: false,
      outdir: "dist/client",
    });
    return { url: site.url };
  })
);
