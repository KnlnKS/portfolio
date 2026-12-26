import { Effect } from "effect";

import { fetchText } from "../http.ts";
import {
  exitIn,
  investor,
  lookedUp,
  readPage,
  withBoard,
} from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://www.craftventures.com";
const firm = investor("Craft Ventures", SITE);

const listed = fetchText(`${SITE}/sitemap.xml`).pipe(
  Effect.map((sitemap) =>
    Array.from(
      sitemap.matchAll(/(?<=<loc>)[^<]+\/portfolio\/[^<]+/gu),
      ([key]) => ({ key, name: "" })
    )
  )
);

const page = (url: string) =>
  readPage(url, ($): Profile => ({
    description: $(".lockup-internal > p").text().trim(),
    name: $("h1").text().trim(),
    status: exitIn(
      $('.portfolio-details-title:contains("Exit")').next().text()
    ),
    website: $('a.button:contains("Visit Website")').attr("href"),
  }));

export const craft: VcConnector = {
  investor: firm,
  portfolio: withBoard(lookedUp(firm, listed, page), getro(340)),
};
