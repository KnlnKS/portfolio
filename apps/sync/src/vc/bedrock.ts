import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

export const bedrock: VcConnector = {
  investor: investor("Bedrock", "https://bedrockcap.com"),
  portfolio: fetchText("https://bedrockcap.com/investments").pipe(
    Effect.map((html) => {
      const $ = load(html);
      // A company is named only by its logo's alt text, as "Vercel logo".
      // Bitcoin is listed too, and is not a company.
      return $('img[src^="/logos/investment-"]:not([src$="bitcoin.svg"])')
        .toArray()
        .map((logo) => ({
          description: $(logo).next().text(),
          name: ($(logo).attr("alt") ?? "").replace(/ (?:logo|wordmark)$/u, ""),
          website: $(logo).closest("a").attr("href"),
        }));
    })
  ),
};
