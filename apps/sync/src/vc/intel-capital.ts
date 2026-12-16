import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, lookedUp, profileIn } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.intelcapital.com";
const PORTFOLIO = `${SITE}/portfolio/`;

const listed = fetchText(PORTFOLIO).pipe(
  Effect.map((html) => {
    const $ = load(html);
    return $("li.company[data-post-id]")
      .toArray()
      .map((company) => ({
        key: $(company).attr("data-post-id") ?? "",
        name: $(company).find(".company-title").text().trim(),
      }));
  })
);

const modal = profileIn(".post-website a", ($) =>
  $(".post-content p").first().text()
);

const firm = investor("Intel Capital", SITE);

export const intelCapital: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, (id) =>
    fetchText(`${SITE}/wp-admin/admin-ajax.php`, {
      form: { action: "portfolio_modal", post_id: id },
      headers: { referer: PORTFOLIO, "x-requested-with": "XMLHttpRequest" },
    }).pipe(Effect.map(modal))
  ),
};
