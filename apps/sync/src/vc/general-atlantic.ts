import { load } from "cheerio";
import { Effect } from "effect";

import { fetchText } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const SITE = "https://www.generalatlantic.com";
const NOT_EXITED = "1970";

export const generalAtlanticPage = (html: string) => {
  const $ = load(html);
  return {
    companies: $(".investments-item")
      .toArray()
      .map((item): PortfolioCompany => {
        const about = $(item).find(".investments-item__description");
        const website = about.find("a.view-site").attr("href")?.trim();
        about.find("a.view-site").remove();
        const exited =
          $(item).find(".investments-item__exit").text().trim() !== NOT_EXITED;
        return {
          description: about.text(),
          exited,
          name:
            $(item).find(".investments-item__company img").attr("alt") ?? "",
          status: exited ? undefined : "private",
          website,
        };
      }),
    next: $(".pagination a[data-page]").attr("data-page"),
  };
};

const portfolio = Effect.gen(function* portfolio() {
  const companies: PortfolioCompany[] = [];
  let page: string | undefined = "1";
  while (page !== undefined) {
    const read = generalAtlanticPage(
      yield* fetchText(`${SITE}/investments/?pg=${page}`)
    );
    companies.push(...read.companies);
    page = read.next;
  }
  return companies;
});

export const generalAtlantic: VcConnector = {
  investor: investor("General Atlantic", SITE),
  portfolio,
};
