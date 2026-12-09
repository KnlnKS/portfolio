import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect, Layer, Option, Runtime } from "effect";
import { Command, Flag } from "effect/cli";

import { Guessing } from "./ats/detect.ts";
import { HttpLive } from "./client.ts";
import { Store } from "./store.ts";
import { sync } from "./sync.ts";
import { ConsiderSessions } from "./vc/consider.ts";

const run = Command.make(
  "portfolio-sync",
  {
    limit: Flag.Int("limit").pipe(
      Flag.withDescription("Index only the first N companies"),
      Flag.optional
    ),
    only: Flag.String("only").pipe(
      Flag.withDescription("Comma-separated investor slugs"),
      Flag.withDefault("")
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("Where the site's data files are written"),
      Flag.withDefault("../web/public/data")
    ),
  },
  ({ limit, only, out }) =>
    sync({
      limit: Option.getOrUndefined(limit),
      only: only.split(",").filter(Boolean),
      out,
    })
).pipe(Command.withDescription("Rebuild the snapshot the site serves"));

const exitWhenDone: Runtime.Teardown = (exit, onExit) => {
  Runtime.defaultTeardown(exit, (code) => {
    onExit(code);
    process.exit(code);
  });
};

NodeRuntime.runMain(
  run.pipe(
    Command.run({ version: "0.1.0" }),
    Effect.provide(
      Layer.mergeAll(
        HttpLive,
        Store.layer(".cache"),
        Guessing.layer,
        ConsiderSessions.layer
      ).pipe(Layer.provideMerge(NodeServices.layer))
    )
  ),
  { teardown: exitWhenDone }
);
