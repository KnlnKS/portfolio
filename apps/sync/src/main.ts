import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { ATS } from "@portfolio/core/domain";
import { Console, Effect, Layer } from "effect";
import { Argument, Command } from "effect/cli";

import { connectors } from "./ats/registry.ts";
import { HttpLive } from "./http.ts";
import { Store } from "./store.ts";
import { investors } from "./vc/registry.ts";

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
    yield* Console.log(JSON.stringify(companies.slice(0, 5), null, 2));
    yield* Console.log(
      `${companies.length} companies, ${sited.length} with a website, ${companies.filter(({ hints }) => hints?.length).length} with ATS hints`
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
    const postings = yield* connectors[ats].postings(id, new Map());
    yield* Console.log(JSON.stringify(postings.slice(0, 2), null, 2));
    yield* Console.log(`${postings.length} postings`);
  })
).pipe(Command.withDescription("Print what one ATS board returns"));

NodeRuntime.runMain(
  Command.make("portfolio-sync").pipe(
    Command.withSubcommands([portfolio, board]),
    Command.run({ version: "0.1.0" }),
    Effect.provide(
      Layer.mergeAll(HttpLive, Store.layer(".cache")).pipe(
        Layer.provideMerge(NodeServices.layer)
      )
    )
  )
);
