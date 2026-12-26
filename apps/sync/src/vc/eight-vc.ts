import { Effect } from "effect";

import { cardsOn, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const eightVc: VcConnector = {
  investor: investor("8VC", "https://8vc.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = yield* cardsOn(
      "https://8vc.com/companies",
      ".companies-collection_item",
      (card) => ({
        description: card.find(".card-description-text").text().trim(),
        name: card.find('[fs-cmsfilter-field="name"]').text().trim(),
        website: card
          .find("a.card-link")
          .eq(1)
          .filter('[href^="http"]')
          .attr("href"),
      })
    );
    return [...listed, ...(yield* getro(1005))];
  }),
};
