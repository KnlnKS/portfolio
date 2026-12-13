import { Array as Arr, Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { squash } from "../url.ts";
import { hintsOf, investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { nextList } from "./next.ts";

const SITE = "https://initialized.com";
const SOLD = /^[^,]+, (?:acquired by|merged with) /iu;

const Company = Schema.Struct({
  description: maybe(Schema.String),
  name: Schema.String,
  websiteUrl: maybe(Schema.String),
});
const Job = Schema.Struct({ company: Schema.String, url: Schema.String });

export const initializedStatus = (description = "") =>
  SOLD.test(description) ? "acquired" : undefined;

export const initialized: VcConnector = {
  investor: investor("Initialized", SITE),
  portfolio: Effect.zipWith(
    nextList(`${SITE}/portfolio`, "websiteUrl", Company),
    nextList(`${SITE}/jobs`, "company", Job),
    (companies, jobs) => {
      const hiring = Arr.groupBy(jobs, ({ company }) => squash(company));
      return companies.map(
        ({ description, name, websiteUrl }): PortfolioCompany => ({
          description,
          hints: hintsOf(hiring[squash(name)]),
          name,
          status: initializedStatus(description),
          website: websiteUrl,
        })
      );
    },
    { concurrent: true }
  ),
};
