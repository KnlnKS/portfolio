import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { companyDomain, isWithin } from "../url.ts";
import { investor, text } from "./connector.ts";
import type {
  ListedStatus,
  PortfolioCompany,
  VcConnector,
} from "./connector.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://www.qualcommventures.com";
const LINKED_BY_MISTAKE = ["ring.com", "zoom.us"];

const Post = Schema.Struct({
  class_list: Schema.Array(Schema.String),
  content: Schema.Struct({ rendered: Schema.String }),
  title: Schema.Struct({ rendered: Schema.String }),
  yoast_head_json: Schema.Union([
    Schema.Struct({ og_description: Schema.String }),
    Schema.Tuple([]),
  ]),
});

export const qualcommStatus = (
  classes: readonly string[]
): ListedStatus | undefined =>
  (classes.includes("company-status-acquired") && "acquired") ||
  (classes.includes("company-status-ipo") && "public") ||
  (classes.includes("company-status-active") && "private") ||
  undefined;

export const qualcommWebsite = (content: string) => {
  const $ = load(content);
  const address = $("h2").first().next("p");
  const linked = address
    .find("a")
    .toArray()
    .map((link) => $(link).attr("href") ?? "")
    .find(
      (href) =>
        companyDomain(href) !== undefined &&
        !LINKED_BY_MISTAKE.some((site) => isWithin(href, site))
    );
  return linked ?? (address.text().replaceAll(/\s/gu, "") || undefined);
};

export const qualcommVentures: VcConnector = {
  investor: investor("Qualcomm Ventures", SITE),
  portfolio: wordpress(
    SITE,
    "companies",
    "title,class_list,content.rendered,yoast_head_json.og_description",
    Post
  ).pipe(
    Effect.map((posts) =>
      posts.map(
        ({
          class_list,
          content,
          title,
          yoast_head_json: seo,
        }): PortfolioCompany => ({
          description:
            "og_description" in seo ? text(seo.og_description) : undefined,
          name: text(title.rendered),
          status: qualcommStatus(class_list),
          website: qualcommWebsite(content.rendered),
        })
      )
    )
  ),
};
