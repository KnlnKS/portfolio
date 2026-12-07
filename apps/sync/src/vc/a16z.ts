import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const PAGE = "https://a16z.com/portfolio/";

const Companies = Schema.Array(
  Schema.Struct({
    acquirer: maybe(Schema.String),
    company_url: maybe(Schema.String),
    post_title: Schema.String,
    status: maybe(Schema.String),
    ticker_symbol: maybe(Schema.String),
    website_description: maybe(Schema.String),
  })
);

export const a16z: VcConnector = {
  investor: investor("a16z", "https://a16z.com"),
  portfolio: Effect.gen(function* portfolio() {
    const json = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /data-companies="([^"]+)"/u
    );
    const companies = yield* parseJson(PAGE, Companies)(decodeHTML(json));
    return companies.map((company): PortfolioCompany => ({
      description: company.website_description ?? undefined,
      name: company.post_title,
      // An exit names its buyer or its ticker, and may still be listed "Active".
      status:
        (company.acquirer && "acquired") ||
        (company.ticker_symbol && "public") ||
        (company.status === "Active" ? "active" : undefined),
      website: company.company_url ?? undefined,
    }));
  }),
};
