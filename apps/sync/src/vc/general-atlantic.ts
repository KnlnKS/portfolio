import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const SITE = "https://www.generalatlantic.com";
const NOT_EXITED = "1970";

const portfolio = Effect.gen(function* portfolio() {
  const companies: PortfolioCompany[] = [];
  let page: string | undefined = "1";
  while (page !== undefined) {
    const $ = load(yield* fetchText(`${SITE}/investments/?pg=${page}`));
    for (const item of $(".investments-item")) {
      const about = $(item).find(".investments-item__description");
      const website = about.find("a.view-site").attr("href")?.trim();
      about.find("a.view-site").remove();
      const exited =
        $(item).find(".investments-item__exit").text().trim() !== NOT_EXITED;
      companies.push({
        description: about.text(),
        exited,
        name: $(item).find(".investments-item__company img").attr("alt") ?? "",
        status: exited ? undefined : "private",
        website,
      });
    }
    page = $(".pagination a[data-page]").attr("data-page");
  }
  return companies;
});

export const generalAtlantic: VcConnector = {
  investor: investor("General Atlantic", SITE),
  portfolio,
};
