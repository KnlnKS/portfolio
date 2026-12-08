import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { ATS } from "@portfolio/core/domain";
import { Console, Effect, Layer, Option, Runtime } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { Guessing } from "./ats/detect.ts";
import { connectors } from "./ats/registry.ts";
import { HttpLive } from "./client.ts";
import { statusCounts } from "./companies.ts";
import { Store } from "./store.ts";
import { sync } from "./sync.ts";
import { ConsiderSessions } from "./vc/consider.ts";
import { investors } from "./vc/registry.ts";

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

const portfolio = Command.make(
  "portfolio",
  { slug: Argument.String("investor") },
  Effect.fn(function* portfolio({ slug }) {
    const connector = investors.find(({ investor }) => investor.slug === slug);
    if (!connector) {
      const known = investors.map(({ investor }) => investor.slug).join(", ");
      yield* Console.error(`Unknown investor. One of: ${known}`);
      return;
    }
    const companies = yield* connector.portfolio;
    const sited = companies.filter(({ website }) => website);
    const hinted = companies.filter(
      ({ consider, hints = [] }) => consider !== undefined || hints.length > 0
    );
    yield* Console.log(JSON.stringify(companies.slice(0, 5), null, 2));
    yield* Console.log(
      `${companies.length} companies, ${sited.length} with a website, ${hinted.length} with ATS hints; status ${JSON.stringify(statusCounts(companies))}`
    );
  })
).pipe(Command.withDescription("Print what one investor's connector returns"));

const board = Command.make(
  "board",
  {
    ats: Argument.Literals("ats", ATS),
    board: Argument.String("board"),
  },
  Effect.fn(function* board({ ats, board: id }) {
    const postings = yield* connectors[ats].postings(id);
    yield* Console.log(JSON.stringify(postings.slice(0, 2), null, 2));
    yield* Console.log(`${postings.length} postings`);
  })
).pipe(Command.withDescription("Print what one ATS board returns"));

const exitWhenDone: Runtime.Teardown = (exit, onExit) => {
  Runtime.defaultTeardown(exit, (code) => {
    onExit(code);
    process.exit(code);
  });
};

NodeRuntime.runMain(
  Command.make("portfolio-sync").pipe(
    Command.withSubcommands([run, portfolio, board]),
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
