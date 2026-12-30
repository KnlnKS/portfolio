import { Effect } from "effect";

import { broken } from "../http.ts";
import { WEBSITES } from "../overrides.ts";
import { cardsOn, investor, statusOf, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const firm = investor("Threshold Ventures", "https://threshold.vc");
const PAGE = "https://threshold.vc/portfolio";

const listed = cardsOn(
  PAGE,
  '[data-w-tab="Tab 2"] .company_collection-item',
  (card) => {
    const name = card.find(".text-size-xlarge").first().text().trim();
    return {
      name,
      description: card
        .find(".text-size-regular:not(.text-weight-semibold)")
        .first()
        .text()
        .trim(),
      status: statusOf(card.find(".text-weight-bold").first().text()),
      website:
        WEBSITES[firm.slug]?.[name] ??
        card.find('a:contains("Company website")').first().attr("href"),
    };
  }
).pipe(
  Effect.filterOrFail(
    (companies) => companies.length > 0 && companies.every(({ name }) => name),
    () =>
      broken(
        PAGE,
        "Threshold is missing cards or names, so discovery would lose companies. Fix: check the full portfolio tab."
      )
  )
);

export const threshold: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    listed,
    consider("https://jobs.threshold.vc", "threshold-ventures")
  ),
};
