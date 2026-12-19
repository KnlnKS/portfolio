import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Alchemy from "alchemy";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

export default Alchemy.Stack(
  "Portfolio",
  { providers: Cloudflare.providers(), state: Cloudflare.state() },
  Effect.gen(function* stack() {
    const site = yield* Cloudflare.Website.StaticSite("Site", {
      assets: { htmlHandling: "none" },
      command: "pnpm build:deploy",
      crons: ["7 * * * *"],
      env: { SYNC_DISPATCH_TOKEN: Config.Redacted("SYNC_DISPATCH_TOKEN") },
      main: "./src/worker.ts",
      memo: false,
      name: "portfolio",
      outdir: "dist/client",
    });
    return { url: site.url };
  })
);
