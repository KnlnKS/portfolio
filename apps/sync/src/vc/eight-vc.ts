import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const eightVc: VcConnector = {
  investor: investor("8VC", "https://8vc.com"),
  portfolio: Effect.gen(function* portfolio() {
    const $ = load(yield* fetchText("https://8vc.com/companies"));
    const listed = $(".companies-collection_item")
      .toArray()
      .map((card) => ({
        description: $(card).find(".card-description-text").text().trim(),
        name: $(card).find('[fs-cmsfilter-field="name"]').text().trim(),
        // A card's links are its page, website, Twitter and LinkedIn, in that
        // order; one it lacks is "#".
        website: $(card)
          .find("a.card-link")
          .eq(1)
          .filter('[href^="http"]')
          .attr("href"),
      }));
    return [...listed, ...(yield* getro(1005))];
  }),
};
