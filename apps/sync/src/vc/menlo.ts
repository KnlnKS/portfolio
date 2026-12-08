import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { investor, statusOf, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const Cards = Schema.Struct({ data: Schema.String });

export const menlo: VcConnector = {
  investor: investor("Menlo Ventures", "https://menlovc.com"),
  portfolio: Effect.gen(function* portfolio() {
    const { data } = yield* fetchJson(
      "https://menlovc.com/wp-json/menlovc/v1/portfolio",
      Cards
    );
    const $ = load(data);
    const listed = $('[data-module="card-company"]')
      .toArray()
      .map((card) => ({
        description: $(card).find(".body-small").first().text().trim(),
        name: $(card).find("h3.h5").text().trim(),
        status: statusOf(
          $(card).find(".js-company-card .wysiwyg-section").text().trim()
        ),
        website: $(card).find("a.portfolio-details-link").attr("href"),
      }));
    return withBoard(listed, yield* getro(767));
  }),
};
