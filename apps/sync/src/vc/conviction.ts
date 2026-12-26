import { investor, readPage } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.conviction.com";

export const conviction: VcConnector = {
  investor: investor("Conviction", SITE),
  portfolio: readPage(SITE, ($) =>
    $('h2:contains("Portfolio") ~ ul')
      .first()
      .find("li > a:first-child")
      .toArray()
      .map((link) => ({
        name: $(link).text().trim(),
        website: $(link).attr("href"),
      }))
  ),
};
