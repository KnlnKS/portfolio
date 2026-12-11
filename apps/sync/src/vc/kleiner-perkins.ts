import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, statusOf, text, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://www.kleinerperkins.com";

const Company = Schema.Struct({
  acf: Schema.Struct({
    tagline: maybe(Schema.String),
    timing: maybe(Schema.String),
    website_url: maybe(Schema.String),
  }),
  title: Schema.Struct({ rendered: Schema.String }),
});

const listed = wordpress(
  SITE,
  "company",
  "title,acf.tagline,acf.timing,acf.website_url",
  Company
).pipe(
  Effect.map((companies) =>
    companies.map(({ acf, title }): PortfolioCompany => ({
      description: acf.tagline,
      name: text(title.rendered),
      status: statusOf(acf.timing),
      website: acf.website_url,
    }))
  )
);

export const kleinerPerkins: VcConnector = {
  investor: investor("Kleiner Perkins", SITE),
  portfolio: withBoard(
    listed,
    consider("https://jobs.kleinerperkins.com", "kleiner-perkins")
  ),
};
