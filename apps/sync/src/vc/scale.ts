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

const SITE = "https://www.scalevp.com";

const firm = investor("Scale Venture Partners", SITE);

export const scale: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(firm, {
      listed: webflow(
        `${SITE}/portfolio`,
        ".portfolio_list",
        'a[href^="/portfolio/"]',
        (row) => ({
          name: row.find('[fs-list-field="name"]').text().trim(),
          status: statusOf(row.find('[fs-list-field="Status"]').text()),
        })
      ),
      website: linkOn('.portfolio-col .button:contains("Website") a'),
    }),
    getro(776)
  ),
};
