import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    exit: maybe(Schema.String),
    name: Schema.String,
    website: maybe(Schema.String),
  })
);

export const gv: VcConnector = {
  investor: investor("GV", "https://www.gv.com"),
  portfolio: withBoard(
    sanity(
      "v5ygm6ip",
      `*[_type=="company"]{name,website,"exit":acquiredBy}`,
      Companies
    ).pipe(
      Effect.map((companies) =>
        companies.map(({ exit, name, website }): PortfolioCompany => ({
          name: name.replace(/\s*\*\s*$/u, ""),
          status: exit ? "exited" : undefined,
          website,
        }))
      )
    ),
    consider("https://jobs.gv.com", "gv")
  ),
};
