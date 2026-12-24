import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, lookedUp, profileOn, statusOf } from "./connector.ts";
import type { Listed, VcConnector } from "./connector.ts";

const SITE = "https://www.ciscoinvestments.com";
const FUNDS_FILED_AS_COMPANIES = new Set([
  "Capnamic Ventures",
  "Monk's Hill Ventures",
  "Walden International",
]);
const firm = investor("Cisco Investments", SITE);

export const ciscoCompanies = (html: string) => {
  const $ = load(html);
  return $('.portfolio-card[data-investment_type="direct_investment"]')
    .toArray()
    .map((card): Listed => {
      const standing = $(card).attr("data-investment_status");
      return {
        exited: standing === "exit",
        key: new URL($(card).find("a").attr("href") ?? "", SITE).href,
        name: ($(card).find("img").attr("alt") ?? "").replace(/\s+logo$/iu, ""),
        status: statusOf(standing),
      };
    })
    .filter(({ name }) => !FUNDS_FILED_AS_COMPANIES.has(name));
};

export const ciscoInvestments: VcConnector = {
  investor: firm,
  portfolio: lookedUp(
    firm,
    fetchText(`${SITE}/portfolio`).pipe(Effect.map(ciscoCompanies)),
    profileOn('a[aria-label="Website"]', ($) =>
      $(".company-about p").first().text()
    )
  ),
};
