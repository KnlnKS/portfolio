import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { capture, fetchText, maybe, parseJson } from "../http.ts";
import { investor, statusOf } from "./connector.ts";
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
      description: company.website_description,
      name: company.post_title,
      status:
        (company.acquirer && "acquired") ||
        (company.ticker_symbol && "public") ||
        statusOf(company.status),
      website: company.company_url,
    }));
  }),
};
