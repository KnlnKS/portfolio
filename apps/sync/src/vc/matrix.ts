import { Effect } from "effect";

import { investor, statusOf } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { webflow } from "./webflow.ts";

const SITE = "https://matrix.vc";
const COMPANY = "a.text-size-large";

export const matrix: VcConnector = {
  investor: investor("Matrix", SITE),
  portfolio: webflow(
    `${SITE}/`,
    '.main-investments-list[data-list="all"]',
    COMPANY,
    (row) => {
      const exit = row
        .find('[fs-list-field="category"]')
        .toArray()
        .map((category) => statusOf(row.find(category).text()))
        .find((status) => status !== undefined);
      return {
        exited: exit !== undefined,
        name: row.find(COMPANY).text().trim(),
        status: exit ?? "private",
      };
    }
  ).pipe(
    Effect.map((rows) =>
      rows.map(({ key, ...company }): PortfolioCompany => ({
        ...company,
        website: key,
      }))
    )
  ),
};
