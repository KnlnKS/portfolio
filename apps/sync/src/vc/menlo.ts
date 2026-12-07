import type { CompanyStatus } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { investor, withStatus } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

// Every company card, rendered as one HTML string.
const Cards = Schema.Struct({ data: Schema.String });

// A card's last column reads "Acquired by Cisco", "NASDAQ: ROKU", "NASDAQ:
// POSH; later acquired by Naver" or nothing.
const status = (exit: string): CompanyStatus | undefined => {
  if (/acquired/iu.test(exit)) {
    return "acquired";
  }
  return /^[A-Z]+: /u.test(exit) ? "public" : undefined;
};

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
        status: status(
          $(card).find(".js-company-card .wysiwyg-section").text().trim()
        ),
        website: $(card).find("a.portfolio-details-link").attr("href"),
      }));
    return withStatus([...listed, ...(yield* getro(767))], listed);
  }),
};
