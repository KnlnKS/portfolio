import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

// Every company card, rendered as one HTML string.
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
        website: $(card).find("a.portfolio-details-link").attr("href"),
      }));
    return [...listed, ...(yield* getro(767))];
  }),
};
