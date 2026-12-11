import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { investor, statusOf, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const Companies = Schema.Struct({
  data: Schema.Struct({
    companiesPage: Schema.Struct({
      items: Schema.Array(
        Schema.Struct({
          description: maybe(Schema.String),
          name: Schema.String,
          status: maybe(Schema.Struct({ name: Schema.String })),
          website: maybe(Schema.String),
        })
      ),
    }),
  }),
});

const listed = fetchJson("https://cms.ivp.com/api", Companies, {
  body: {
    query:
      "{companiesPage(returnAll:true){items{name description:headline website:websiteUrl status{name}}}}",
  },
}).pipe(
  Effect.map(({ data }) =>
    data.companiesPage.items.map(
      ({ status, ...company }): PortfolioCompany => ({
        ...company,
        status: statusOf(status?.name),
      })
    )
  )
);

export const ivp: VcConnector = {
  investor: investor("IVP", "https://www.ivp.com"),
  portfolio: withBoard(listed, consider("https://careers.ivp.com", "ivp")),
};
