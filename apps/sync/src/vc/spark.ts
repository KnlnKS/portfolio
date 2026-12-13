import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { exitIn, investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const SITE = "https://www.sparkcapital.com";

export const spark: VcConnector = {
  investor: investor("Spark Capital", SITE),
  portfolio: fetchText(`${SITE}/companies`).pipe(
    Effect.map((html) => {
      const $ = load(html);
      return $(".all-companies-collection .w-dyn-item")
        .toArray()
        .map((card): PortfolioCompany => {
          const field = (selector: string) =>
            $(card).find(selector).first().text().trim() || undefined;
          return {
            description: field(".company-specs"),
            name: $(card).find("h3").text().trim(),
            status: exitIn(field(".acquisition-spec")),
            website: $(card).find("a.company-link").attr("href"),
          };
        });
    })
  ),
};
