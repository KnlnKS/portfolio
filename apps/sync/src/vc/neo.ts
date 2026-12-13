import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { aside, exitIn, investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { nextList } from "./next.ts";

const Company = Schema.Struct({
  name: Schema.String,
  oneLiner: maybe(Schema.String),
  websiteUrl: maybe(Schema.String),
});

export const neo: VcConnector = {
  investor: investor("Neo", "https://neo.com"),
  portfolio: nextList(
    "https://portal.neo.com/embed/portfolio",
    "websiteUrl",
    Company
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ name, oneLiner, websiteUrl }): PortfolioCompany => {
        const { name: title, note } = aside(name);
        return {
          description: oneLiner,
          name: title,
          status: exitIn(note),
          website: websiteUrl,
        };
      })
    )
  ),
};
