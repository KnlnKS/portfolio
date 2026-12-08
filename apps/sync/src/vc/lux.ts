import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { investor, linkOn, statusOf, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Results = Schema.Struct({
  info: Schema.Struct({ page: Schema.Struct({ num_pages: Schema.Number }) }),
  records: Schema.Struct({
    page: Schema.Array(
      Schema.Struct({
        body: Schema.String,
        description: maybe(Schema.String),
        title: Schema.String,
        url: Schema.String,
      })
    ),
  }),
});

const search = (page: number) =>
  fetchJson(
    "https://search-api.swiftype.com/api/v1/public/engines/search.json",
    Results,
    {
      body: {
        engine_key: "qBVXyAq34soKJz5N8n5w",
        fetch_fields: { page: ["body", "description", "title", "url"] },
        filters: { page: { collections: ["companies"] } },
        page: page + 1,
        per_page: 100,
      },
    }
  );

const status = (body: string) =>
  statusOf(/Milestones(.*?)Founders/u.exec(body)?.[1]);

const FIRM = investor("Lux Capital", "https://www.luxcapital.com");

export const lux: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const pages = yield* paged(search, (first) => first.info.page.num_pages);
    return yield* withSiteOnly(
      FIRM.slug,
      yield* getro(103),
      pages.flatMap(({ records }) =>
        records.page.map(({ body, description, title, url }) => ({
          description,
          key: url,
          name: title,
          status: status(body),
        }))
      ),
      linkOn("a.is-accent.is-company-detail:not(.w-condition-invisible)")
    );
  }),
};
