import type { CompanyStatus } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, paged } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

// Fixed by the server.
const PAGE = 30;
// Companies that have not exited show no status.
const STATUSES: Record<string, CompanyStatus> = {
  Acquired: "acquired",
  IPO: "public",
};

// The site's own "Load More": each page is an HTML fragment inside JSON.
const Page = Schema.Struct({
  data: Schema.Struct({
    articles: Schema.String,
    total_posts: Schema.Number,
  }),
});

export const obvious: VcConnector = {
  investor: investor("Obvious Ventures", "https://obvious.com"),
  portfolio: paged(
    (page) =>
      fetchJson("https://obvious.com/wp-admin/admin-ajax.php", Page, {
        form: { action: "portfolio_load_more", paged: String(page + 1) },
      }),
    (first) => Math.ceil(first.data.total_posts / PAGE)
  ).pipe(
    Effect.map((pages) => {
      const $ = load(pages.map(({ data }) => data.articles).join(""));
      return $(".list-secondary__item")
        .toArray()
        .map((item) => ({
          description: $(item).find(".list-secondary__text").text().trim(),
          name: $(item).find(".list-secondary__title strong").text().trim(),
          status:
            STATUSES[
              $(item)
                .find('.list-secondary__meta div:contains("Status:") strong')
                .text()
            ],
          website: $(item).find("a.list-secondary__link").attr("href"),
        }));
    })
  ),
};
