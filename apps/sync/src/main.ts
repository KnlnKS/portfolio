import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Effect, Layer, Option, Runtime } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { backfillWorkday } from "./ats/workday.ts";
import { Reading } from "./board.ts";
import { HttpLive, discoveryPace } from "./client.ts";
import { discover } from "./discover.ts";
import { READERS, readBatch } from "./read.ts";
import { Records } from "./records.ts";
import { Store } from "./store.ts";
import { sync } from "./sync.ts";
import { ConsiderBoards } from "./vc/consider.ts";
import { investors } from "./vc/registry.ts";

const cache = Layer.unwrap(
  Effect.map(
    Config.Boolean("PARTITION_CACHE").pipe(Config.withDefault(false)),
    (partition) => Store.layer(".cache", partition)
  )
);

const OUT = "../web/public";

const read = Command.make(
  "read",
  { reader: Argument.Literals("reader", READERS) },
  ({ reader }) => readBatch(reader)
);
const assemble = Command.make("assemble", {}, () =>
  sync({ assemble: true, out: OUT })
);

const run = Command.make(
  "sync",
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
      Flag.withDescription("Where the site's data files and logos are written"),
      Flag.withDefault(OUT)
    ),
  },
  ({ limit, only, out }) =>
    sync({
      limit: Option.getOrUndefined(limit),
      only: only.split(",").filter(Boolean),
      out,
    })
).pipe(
  Command.withDescription(
    "Read every recorded board and rebuild the snapshot the site serves"
  )
);

const backfill = Command.make(
  "workday",
  { board: Argument.String("board") },
  ({ board }) =>
    backfillWorkday(board).pipe(
      Effect.flatMap((jobs) =>
        Effect.logInfo(board, jobs.length, "jobs cached")
      )
    )
).pipe(
  Command.withDescription(
    "Fill the local cache for one Workday board without publishing it"
  )
);

const find = Command.make("discover", {}, () =>
  discover(investors).pipe(discoveryPace)
).pipe(
  Command.withDescription(
    "Read every investor's portfolio and record each company and its board"
  )
);

const exitWhenDone: Runtime.Teardown = (exit, onExit) => {
  Runtime.defaultTeardown(exit, (code) => {
    onExit(code);
    process.exit(code);
  });
};

NodeRuntime.runMain(
  Command.make("portfolio-sync").pipe(
    Command.withSubcommands([run, read, assemble, find, backfill]),
    Command.run({ version: "0.1.0" }),
    Effect.provide(
      Layer.mergeAll(
        HttpLive,
        Records.layer("../../companies"),
        Reading.layer,
        ConsiderBoards.layer
      ).pipe(Layer.provideMerge(cache), Layer.provideMerge(NodeServices.layer))
    )
  ),
  { teardown: exitWhenDone }
);
