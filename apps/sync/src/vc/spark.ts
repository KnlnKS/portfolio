import { cardsOn, exitIn, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.sparkcapital.com";

export const spark: VcConnector = {
  investor: investor("Spark Capital", SITE),
  portfolio: cardsOn(
    `${SITE}/companies`,
    ".all-companies-collection .w-dyn-item",
    (card) => {
      const field = (selector: string) =>
        card.find(selector).first().text().trim() || undefined;
      return {
        description: field(".company-specs"),
        name: card.find("h3").text().trim(),
        status: exitIn(field(".acquisition-spec")),
        website: card.find("a.company-link").attr("href"),
      };
    }
  ),
};
