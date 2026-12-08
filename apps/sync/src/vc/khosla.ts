import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { statusOf, investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const khosla: VcConnector = {
  investor: investor("Khosla Ventures", "https://www.khoslaventures.com"),
  portfolio: withBoard(
    fetchText("https://www.khoslaventures.com/portfolio").pipe(
      Effect.map((html) => {
        const $ = load(html);
        return $("a.company-card-wrapper")
          .toArray()
          .map((card) => ({
            description: $(card).find(".company-card-title").text().trim(),
            name: $(card).find(".back-company-title").text().trim(),
            status: statusOf($(card).find(".stock-ticker-text").text()),
            website: $(card).attr("href"),
          }));
      })
    ),
    getro(257)
  ),
};
