import { Effect } from "effect";

import { investor, linkOn, statusOf, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.generalcatalyst.com";
const STATES = ["acquired", "ipo", "active"];

const FIRM = investor("General Catalyst", SITE);

export const generalCatalyst: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const listed = yield* webflow(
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
    );
    return yield* withSiteOnly(
      FIRM.slug,
      yield* getro(222),
      listed,
      linkOn('a.portfolio_link-block:contains("Website")')
    );
  }),
};
