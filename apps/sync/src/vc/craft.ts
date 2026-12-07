import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText, parseJson } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, PortfolioCompany, withStatus } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITEMAP = "https://www.craftventures.com/sitemap.xml";

// "Acquired by Uber in 2020", "IPO on May 10, 2019", both in turn, or nothing.
const status = (exit: string) => {
  if (exit.includes("Acquired")) {
    return "acquired";
  }
  return exit.startsWith("IPO") ? "public" : undefined;
};

// A company's name, website, description and exit appear only on its own
// page, so the four are remembered together as JSON.
const company = (url: string) =>
  fetchText(url).pipe(
    Effect.map((html) => {
      const $ = load(html);
      return JSON.stringify({
        description: $(".lockup-internal > p").text().trim(),
        name: $("h1").text().trim(),
        status: status(
          $('.portfolio-details-title:contains("Exit")').next().text()
        ),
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
    const pages = yield* remembered("craft-companies", urls, company);
    const listed = yield* Effect.forEach(
      urls.flatMap((url) => pages[url] ?? []),
      parseJson(SITEMAP, PortfolioCompany)
    );
    return withStatus([...listed, ...(yield* getro(340))], listed);
  }),
};
