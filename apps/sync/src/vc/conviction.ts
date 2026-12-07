import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.conviction.com";

export const conviction: VcConnector = {
  investor: investor("Conviction", SITE),
  portfolio: fetchText(SITE).pipe(
    Effect.map((html) => {
      const $ = load(html);
      return $('h2:contains("Portfolio") ~ ul')
        .first()
        .find("li > a:first-child")
        .toArray()
        .map((link) => ({
          name: $(link).text().trim(),
          website: $(link).attr("href"),
        }));
    })
  ),
};
