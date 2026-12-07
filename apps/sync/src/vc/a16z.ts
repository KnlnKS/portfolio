import { Effect, Schema } from "effect";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const PAGE = "https://a16z.com/portfolio/";

const Companies = Schema.Array(
  Schema.Struct({
    overview: maybe(Schema.String),
    title: Schema.String,
    web: maybe(Schema.String),
  })
);

export const a16z: VcConnector = {
  investor: investor("a16z", "https://a16z.com"),
  portfolio: Effect.gen(function* portfolio() {
    const json = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /window\.a16z_portfolio_companies\s*=\s*(\[.*?\]);\s*<\/script>/su
    );
    const companies = yield* parseJson(PAGE, Companies)(json);
    return companies.map(({ overview, title, web }) => ({
      description: overview ?? undefined,
      name: title,
      website: web ?? undefined,
    }));
  }),
};
