import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText, maybe } from "../http.ts";
import {
  investor,
  lookedUp,
  profileOn,
  statusOf,
  text,
  withBoard,
} from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://radical.vc";

const Company = Schema.Struct({
  link: Schema.String,
  title: Schema.Struct({ rendered: Schema.String }),
  yoast_head_json: maybe(Schema.Struct({ description: maybe(Schema.String) })),
});

const listed = Effect.zipWith(
  fetchText(`${SITE}/portfolio/`),
  wordpress(SITE, "company", "link,title,yoast_head_json.description", Company),
  (grid, companies) => {
    const $ = load(grid);
    const shown = new Map(
      $("a.portfolio-item")
        .toArray()
        .map((card) => [
          $(card).attr("href"),
          statusOf($(card).find(".exited-tag").text()),
        ])
    );
    return companies
      .filter(({ link }) => shown.has(link))
      .map(({ link, title, yoast_head_json: seo }) => ({
        description: seo?.description,
        key: link,
        name: text(title.rendered),
        status: shown.get(link),
      }));
  },
  { concurrent: true }
);

const firm = investor("Radical Ventures", SITE);

export const radical: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(firm, listed, profileOn(".co-meta-item-web a")),
    getro(816)
  ),
};
