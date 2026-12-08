import { linkOn, siteOnly, statusOf } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.generalcatalyst.com";
const STATES = ["acquired", "ipo", "active"];

export const generalCatalyst = siteOnly("General Catalyst", SITE, {
  board: getro(222),
  listed: webflow(
    `${SITE}/portfolio`,
    '[fs-list-instance="main"][fs-list-element="list"]',
    'a[href^="/companies/"]',
    (item) => ({
      name: item.find("h2").text().trim(),
      status: statusOf(
        STATES.find(
          (state) => item.find(`[fs-list-field="${state}"]`).text() === "true"
        )
      ),
    })
  ),
  website: linkOn('a.portfolio_link-block:contains("Website")'),
});
