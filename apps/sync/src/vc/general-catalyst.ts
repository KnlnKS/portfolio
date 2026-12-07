import type { CompanyStatus } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://www.generalcatalyst.com";
// Each company carries a true/false field per state; the first one set wins.
const STATES = [
  ["acquired", "acquired"],
  ["ipo", "public"],
  ["active", "active"],
] as const;

const website = (path: string) =>
  fetchText(`${SITE}${path}`).pipe(
    Effect.map((html) =>
      load(html)('a.portfolio_link-block:contains("Website")').attr("href")
    )
  );

export const generalCatalyst: VcConnector = {
  investor: investor("General Catalyst", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const listed: {
      key: string;
      name: string;
      status: CompanyStatus | undefined;
    }[] = [];
    // The page parameter is a generated id, so each page names the next.
    let next: string | undefined = "";
    do {
      const $ = load(yield* fetchText(`${SITE}/portfolio${next}`));
      const list = $('[fs-list-instance="main"][fs-list-element="list"]');
      for (const item of list.find(".portfolio_collection-item")) {
        listed.push({
          key: $(item).find('a[href^="/companies/"]').attr("href") ?? "",
          name: $(item).find("h2").text().trim(),
          status: STATES.find(
            ([field]) =>
              $(item).find(`[fs-list-field="${field}"]`).text() === "true"
          )?.[1],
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
