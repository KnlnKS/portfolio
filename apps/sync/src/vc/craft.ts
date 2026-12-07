import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, PortfolioCompany, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITEMAP = "https://www.craftventures.com/sitemap.xml";

const status = (exit: string) => {
  if (exit.includes("Acquired")) {
    return "acquired";
  }
  return exit.startsWith("IPO") ? "public" : undefined;
};

const company = (url: string) =>
  fetchText(url).pipe(
    Effect.map((html): PortfolioCompany => {
      const $ = load(html);
      return {
        description: $(".lockup-internal > p").text().trim(),
        name: $("h1").text().trim(),
        status: status(
          $('.portfolio-details-title:contains("Exit")').next().text()
        ),
        website: $('a.button:contains("Visit Website")').attr("href"),
      };
    })
  );

export const craft: VcConnector = {
  investor: investor("Craft Ventures", "https://www.craftventures.com"),
  portfolio: Effect.gen(function* portfolio() {
    const urls =
      (yield* fetchText(SITEMAP)).match(
        /(?<=<loc>)[^<]+\/portfolio\/[^<]+/gu
      ) ?? [];
    const pages = yield* remembered(
      "craft-companies",
      urls,
      PortfolioCompany,
      company
    );
    const listed = urls.flatMap((url) => pages.get(url) ?? []);
    return withBoard(listed, yield* getro(340));
  }),
};
