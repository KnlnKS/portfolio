import { cardsOn, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

export const bedrock: VcConnector = {
  investor: investor("Bedrock", "https://bedrockcap.com"),
  portfolio: cardsOn(
    "https://bedrockcap.com/investments",
    'img[src^="/logos/investment-"]:not([src$="bitcoin.svg"])',
    (logo) => ({
      description: logo.next().text(),
      name: (logo.attr("alt") ?? "").replace(/ (?:logo|wordmark)$/u, ""),
      website: logo.closest("a").attr("href"),
    })
  ),
};
