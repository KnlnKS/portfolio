import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { exitIn, investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const SITE = "https://www.norwest.com";

const listed = fetchText(`${SITE}/companies/`).pipe(
  Effect.map((html) => {
    const $ = load(html);
    return $(".nwco-tile")
      .toArray()
      .map((tile): PortfolioCompany => {
        const part = (name: string) => $(tile).find(`.nwco-${name}`);
        return {
          description: part("panel__desc").text().trim(),
          name: part("tile__name").text().trim(),
          status:
            $(tile).attr("data-status") === "active"
              ? "private"
              : exitIn(part("tile__exit").text()),
          website: part("tile__inner").attr("href"),
        };
      });
  })
);

export const norwest: VcConnector = {
  investor: investor("Norwest", SITE),
  portfolio: withBoard(
    listed,
    consider("https://careers.nvp.com", "norwest-venture-partners")
  ),
};
