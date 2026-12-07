import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const khosla: VcConnector = {
  investor: investor("Khosla Ventures", "https://www.khoslaventures.com"),
  portfolio: Effect.gen(function* portfolio() {
    const $ = load(
      yield* fetchText("https://www.khoslaventures.com/portfolio")
    );
    const listed = $("a.company-card-wrapper")
      .toArray()
      .map((card) => ({
        description: $(card).find(".company-card-title").text().trim(),
        name: $(card).find(".back-company-title").text().trim(),
        website: $(card).attr("href"),
      }));
    // The site shows a curated third of what the firm's job board covers.
    return [...listed, ...(yield* getro(257))];
  }),
};
