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
