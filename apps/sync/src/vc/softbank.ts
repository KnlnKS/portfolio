import { Effect, Schema } from "effect";

import { inlined, maybe } from "../http.ts";
import { investor, lookedUp, profileOn, statusOf, text } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { NEXT_DATA } from "./next.ts";

const SITE = "https://visionfund.com";

const Company = Schema.Struct({
  company_status: maybe(Schema.Struct({ title: Schema.String })),
  overview: maybe(Schema.String),
  slug: Schema.String,
  title: Schema.String,
});
const Page = Schema.Struct({
  props: Schema.Struct({
    pageProps: Schema.Struct({
      entry: Schema.Struct({
        modules: Schema.Array(
          Schema.Struct({
            portfolio_companies: maybe(
              Schema.Struct({ data: Schema.Array(Company) })
            ),
          })
        ),
      }),
    }),
  }),
});

const listed = inlined(`${SITE}/portfolio`, NEXT_DATA, Page).pipe(
  Effect.map(({ props }) =>
    props.pageProps.entry.modules.flatMap(
      ({ portfolio_companies: companies }) =>
        (companies?.data ?? []).map((company) => ({
          description: company.overview && text(company.overview),
          key: `${SITE}/portfolio/${company.slug}`,
          name: company.title,
          status: statusOf(company.company_status?.title),
        }))
    )
  )
);

const firm = investor("SoftBank Vision Fund", SITE);

export const softbank: VcConnector = {
  investor: firm,
  portfolio: lookedUp(
    firm,
    listed,
    profileOn('[class*="portfolio_logoWrapper"] a')
  ),
};
