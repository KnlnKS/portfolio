import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, stageStatus, text } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { termIn, wordpress } from "./wordpress.ts";

const SITE = "https://pear.vc";

const Company = Schema.Struct({
  class_list: Schema.Array(Schema.String),
  meta: Schema.Struct({ _links_to: maybe(Schema.String) }),
  title: Schema.Struct({ rendered: Schema.String }),
});

export const pear: VcConnector = {
  investor: investor("Pear VC", SITE),
  portfolio: wordpress(
    SITE,
    "companies",
    "title,meta._links_to,class_list",
    Company
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ class_list, meta, title }): PortfolioCompany => ({
        name: text(title.rendered),
        status: stageStatus(termIn(class_list, "current-stage-company")),
        website: meta._links_to || undefined,
      }))
    )
  ),
};
