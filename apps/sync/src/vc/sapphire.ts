import type { CompanyStatus } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const SITE = "https://sapphireventures.com";

const FILTERS: readonly (readonly [string, CompanyStatus])[] = [
  ["filter__ma", "acquired"],
  ["filter__ipo", "public"],
  ["filter__private", "active"],
];

export const sapphireStatus = (classes = "") =>
  FILTERS.find(([filter]) => classes.split(" ").includes(filter))?.[1];

const listed = fetchText(`${SITE}/companies/`).pipe(
  Effect.map((html) => {
    const $ = load(html);
    return $("li:has(.companies-v2-list-items-title)")
      .toArray()
      .map((card): PortfolioCompany => ({
        description: $(card)
          .find(".companies-v2-list-items-text")
          .text()
          .trim(),
        name: $(card).find("h3").text().trim(),
        status: sapphireStatus($(card).attr("class")),
        website: $(card).find(".companies-v2-list-items-back > a").attr("href"),
      }));
  })
);

export const sapphire: VcConnector = {
  investor: investor("Sapphire Ventures", SITE),
  portfolio: withBoard(listed, getro(199)),
};
