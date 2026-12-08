import { linkOn, siteOnly, statusOf } from "./connector.ts";
import { getro } from "./getro.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://www.scalevp.com";

export const scale = siteOnly("Scale Venture Partners", SITE, {
  board: getro(776),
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
});
