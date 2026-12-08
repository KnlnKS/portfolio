import { Effect } from "effect";

import { investor, linkOn, statusOf, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.scalevp.com";
const FIRM = investor("Scale Venture Partners", SITE);

export const scale: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const [listed, board] = yield* Effect.all(
      [
        webflow(
          `${SITE}/portfolio`,
          ".portfolio_list",
          'a[href^="/portfolio/"]',
          (row) => ({
            name: row.find('[fs-list-field="name"]').text().trim(),
            status: statusOf(row.find('[fs-list-field="Status"]').text()),
          })
        ),
        getro(776),
      ],
      { concurrency: "unbounded" }
    );
    return yield* withSiteOnly(
      FIRM.slug,
      board,
      listed,
      linkOn('.portfolio-col .button:contains("Website") a')
    );
  }),
};
