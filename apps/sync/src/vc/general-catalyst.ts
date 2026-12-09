import {
  investor,
  linkOn,
  lookedUp,
  statusOf,
  withBoard,
} from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.generalcatalyst.com";
const STATES = ["acquired", "ipo", "active"];

const firm = investor("General Catalyst", SITE);

export const generalCatalyst: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(firm, {
      listed: webflow(
        `${SITE}/portfolio`,
        '[fs-list-instance="main"][fs-list-element="list"]',
        'a[href^="/companies/"]',
        (item) => ({
          name: item.find("h2").text().trim(),
          status: statusOf(
            STATES.find(
              (state) =>
                item.find(`[fs-list-field="${state}"]`).text() === "true"
            )
          ),
        })
      ),
      website: linkOn('a.portfolio_link-block:contains("Website")'),
    }),
    getro(222)
  ),
};
