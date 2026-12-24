import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import {
  investor,
  lookedUp,
  profileOn,
  statusOf,
  withBoard,
} from "./connector.ts";
import type { Listed, VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";

const SITE = "https://capitalg.com";
const PORTFOLIO = `${SITE}/portfolio/`;
const NAME = '[data-slot="find-name"]';
const firm = investor("CapitalG", SITE);

export const capitalgStatus = (badge: string) =>
  badge === "" || badge === "NEW" ? "private" : statusOf(badge);

export const capitalgCompanies = (html: string) => {
  const $ = load(html);
  const cards = $(`a:has(${NAME})`)
    .toArray()
    .map((card): Listed => ({
      key: new URL($(card).attr("href") ?? "", PORTFOLIO).href,
      name: $(card).find(NAME).text().trim(),
      status: capitalgStatus($(card).find('[class^="badge_"]').text().trim()),
    }));
  return [...new Map(cards.map((card) => [card.key, card])).values()];
};

const ownPage = profileOn('a[aria-label$=" website"]', ($) =>
  $('[class^="body_"] > p').first().text()
);

export const capitalg: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(
      firm,
      fetchText(PORTFOLIO).pipe(Effect.map(capitalgCompanies)),
      (key) =>
        key.startsWith(PORTFOLIO)
          ? ownPage(key)
          : Effect.succeed({ website: key })
    ),
    consider("https://careers.capitalg.com", "capitalg")
  ),
};
