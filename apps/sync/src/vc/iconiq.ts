import { load } from "cheerio";
import { Effect } from "effect";

import { capture, fetchText, paged } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const PAGE = "https://www.iconiq.com/growth/companies?03ce0375_page=";
const EXITED = '[fs-list-field="category"]:contains("IPO/Acquired")';

const page = (at: number) => {
  const url = `${PAGE}${at + 1}`;
  return fetchText(url).pipe(
    Effect.flatMap((html) =>
      Effect.map(
        capture(url, html, /aria-label="Page \d+ of (\d+)"/u),
        (pages) => ({ $: load(html), pages: Number(pages) })
      )
    )
  );
};

export const iconiq: VcConnector = {
  investor: investor("ICONIQ", "https://www.iconiq.com"),
  portfolio: paged(page, (first) => first.pages).pipe(
    Effect.map((pages) =>
      pages.flatMap(({ $ }) =>
        $(".companies-list_grid-item")
          .toArray()
          .map((card): PortfolioCompany => {
            const title = $(card).find('[fs-list-field="name"]');
            return {
              description: title.next().text().trim(),
              name: title.text().trim(),
              status: $(card).find(EXITED).length > 0 ? "exited" : undefined,
              website: $(card).find("a.button-new").attr("href"),
            };
          })
      )
    )
  ),
};
