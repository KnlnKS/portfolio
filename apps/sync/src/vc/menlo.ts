import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { cardsIn, exitIn, investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Cards = Schema.Struct({ data: Schema.String });

export const menlo: VcConnector = {
  investor: investor("Menlo Ventures", "https://menlovc.com"),
  portfolio: withBoard(
    fetchJson("https://menlovc.com/wp-json/menlovc/v1/portfolio", Cards).pipe(
      Effect.map(({ data }) =>
        cardsIn(data, '[data-module="card-company"]', (card) => ({
          description: card.find(".body-small").first().text().trim(),
          name: card.find("h3.h5").text().trim(),
          status: exitIn(card.find(".js-company-card .wysiwyg-section").text()),
          website: card.find("a.portfolio-details-link").attr("href"),
        }))
      )
    ),
    getro(767)
  ),
};
