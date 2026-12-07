import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://www.generalcatalyst.com";

const website = (path: string) =>
  fetchText(`${SITE}${path}`).pipe(
    Effect.map((html) =>
      load(html)('a.portfolio_link-block:contains("Website")').attr("href")
    )
  );

export const generalCatalyst: VcConnector = {
  investor: investor("General Catalyst", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const listed: { key: string; name: string }[] = [];
    // The page parameter is a generated id, so each page names the next.
    let next: string | undefined = "";
    do {
      const $ = load(yield* fetchText(`${SITE}/portfolio${next}`));
      const list = $('[fs-list-instance="main"][fs-list-element="list"]');
      for (const item of list.find(".portfolio_collection-item")) {
        listed.push({
          key: $(item).find('a[href^="/companies/"]').attr("href") ?? "",
          name: $(item).find("h2").text().trim(),
        });
      }
      next = list.parent().find("a.w-pagination-next").attr("href");
    } while (next !== undefined);
    return yield* withSiteOnly(
      "general-catalyst",
      yield* getro(222),
      listed,
      website
    );
  }),
};
