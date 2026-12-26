import { cardsOn, exitIn, investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

export const khosla: VcConnector = {
  investor: investor("Khosla Ventures", "https://www.khoslaventures.com"),
  portfolio: withBoard(
    cardsOn(
      "https://www.khoslaventures.com/portfolio",
      "a.company-card-wrapper",
      (card) => ({
        description: card.find(".company-card-title").text().trim(),
        name: card.find(".back-company-title").text().trim(),
        status: exitIn(card.find(".stock-ticker-text").text()),
        website: card.attr("href"),
      })
    ),
    getro(257)
  ),
};
