import { isText } from "domhandler";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { cardsIn, exitIn, investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://www.madrona.com";
const GRID = `${SITE}/companies/`;
const CARD = "li.post_item";

export const madronaCompanies = (grid: string, exits: string) => {
  const exited = new Set(cardsIn(exits, CARD, (card) => card.attr("id")));
  return cardsIn(grid, CARD, (card): PortfolioCompany => {
    const part = (selector: string) => card.find(selector);
    return {
      description: part(".co_text.desktop").text().trim(),
      name: part(".co_name").text().trim(),
      status: exited.has(card.attr("id"))
        ? exitIn(
            part(".co_journey")
              .contents()
              .toArray()
              .filter(isText)
              .map(({ data }) => data)
              .join(" ")
          )
        : "private",
      website: part('.co_links a:not([href^="https://jobs.madrona.com"])').attr(
        "href"
      ),
    };
  });
};

export const madrona: VcConnector = {
  investor: investor("Madrona", SITE),
  portfolio: withBoard(
    Effect.zipWith(
      fetchText(GRID),
      fetchText(`${GRID}?status=exit`),
      madronaCompanies,
      { concurrent: true }
    ),
    getro(151)
  ),
};
