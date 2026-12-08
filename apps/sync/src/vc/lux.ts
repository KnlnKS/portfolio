import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { statusOf, linkOn, siteOnly } from "./connector.ts";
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

export const lux = siteOnly("Lux Capital", "https://www.luxcapital.com", {
  board: getro(103),
  listed: paged(search, (first) => first.info.page.num_pages).pipe(
    Effect.map((pages) =>
      pages.flatMap(({ records }) =>
        records.page.map(({ body, description, title, url }) => ({
          description,
          key: url,
          name: title,
          status: statusOf(/Milestones(.*?)Founders/u.exec(body)?.[1]),
        }))
      )
    )
  ),
  website: linkOn("a.is-accent.is-company-detail:not(.w-condition-invisible)"),
});
