import { Effect } from "effect";

import { capture, fetchText, paged } from "../http.ts";
import { cardsIn, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const PAGE = "https://www.iconiq.com/growth/companies?03ce0375_page=";

const page = Effect.fnUntraced(function* page(at: number) {
  const url = `${PAGE}${at + 1}`;
  const html = yield* fetchText(url);
  const pages = yield* capture(url, html, /aria-label="Page \d+ of (\d+)"/u);
  return { html, pages: Number(pages) };
});

export const iconiq: VcConnector = {
  investor: investor("ICONIQ", "https://www.iconiq.com"),
  portfolio: paged(page, (first) => first.pages).pipe(
    Effect.map((pages) =>
      pages.flatMap(({ html }) =>
        cardsIn(html, ".companies-list_grid-item", (card) => {
          const title = card.find('[fs-list-field="name"]');
          return {
            description: title.next().text().trim(),
            name: title.text().trim(),
            website: card.find("a.button-new").attr("href"),
          };
        })
      )
    )
  ),
};
