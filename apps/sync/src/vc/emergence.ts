import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, lookedUp, statusOf, withBoard } from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.emcap.com";
const firm = investor("Emergence", SITE);

const listed = webflow(
  `${SITE}/portfolio`,
  ".portfolio-grid",
  'a[href^="/portfolio/"]',
  () => ({ name: "" })
);

const page = (url: string) =>
  fetchText(url).pipe(
    Effect.map((html): Profile => {
      const $ = load(html);
      return {
        name: $("h1").first().text().trim(),
        status: statusOf(
          $('.opacity-30 p:contains("Status")')
            .closest(".margin-bottom")
            .next("p")
            .text()
        ),
      };
    })
  );

export const emergence: VcConnector = {
  investor: firm,
  portfolio: withBoard(lookedUp(firm, listed, page), getro(164)),
};
