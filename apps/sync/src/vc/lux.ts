import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, fetchText, maybe, paged } from "../http.ts";
import { investor, withSiteOnly } from "./connector.ts";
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

// The site's own search index; its portfolio page shows a curated eighth.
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

// A page's text gives the company's own milestones, then its neighbours'.
const status = (body: string) => {
  const milestones = /Milestones(.*?)Founders/u.exec(body)?.[1] ?? "";
  if (/Acqui(?:red|sition)/u.test(milestones)) {
    return "acquired";
  }
  return /IPO|[Pp]ublic/u.test(milestones) ? "public" : undefined;
};

const website = (url: string) =>
  fetchText(url).pipe(
    Effect.map((html) =>
      load(html)(
        "a.is-accent.is-company-detail:not(.w-condition-invisible)"
      ).attr("href")
    )
  );

export const lux: VcConnector = {
  investor: investor("Lux Capital", "https://www.luxcapital.com"),
  portfolio: Effect.gen(function* portfolio() {
    const pages = yield* paged(search, (first) => first.info.page.num_pages);
    return yield* withSiteOnly(
      "lux",
      yield* getro(103),
      pages.flatMap(({ records }) =>
        records.page.map(({ body, description, title, url }) => ({
          description: description ?? undefined,
          key: url,
          name: title,
          status: status(body),
        }))
      ),
      website
    );
  }),
};
