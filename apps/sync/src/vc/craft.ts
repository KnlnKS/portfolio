import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText, parseJson } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, PortfolioCompany } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITEMAP = "https://www.craftventures.com/sitemap.xml";

// A company's name, website and description appear only on its own page, so
// the three are remembered together as JSON.
const company = (url: string) =>
  fetchText(url).pipe(
    Effect.map((html) => {
      const $ = load(html);
      return JSON.stringify({
        description: $(".lockup-internal > p").text().trim(),
        name: $("h1").text().trim(),
        website: $('a.button:contains("Visit Website")').attr("href"),
      });
    })
  );

export const craft: VcConnector = {
  investor: investor("Craft Ventures", "https://www.craftventures.com"),
  portfolio: Effect.gen(function* portfolio() {
    // The portfolio page shows highlights only; the sitemap names every page.
    const urls =
      (yield* fetchText(SITEMAP)).match(
        /(?<=<loc>)[^<]+\/portfolio\/[^<]+/gu
      ) ?? [];
    const pages = yield* remembered("craft", urls, company);
    const listed = yield* Effect.forEach(
      urls.flatMap((url) => pages[url] ?? []),
      parseJson(SITEMAP, PortfolioCompany)
    );
    return [...listed, ...(yield* getro(340))];
  }),
};
