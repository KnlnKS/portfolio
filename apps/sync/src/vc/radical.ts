import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText } from "../http.ts";
import { investor, linkOn, statusOf, text, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://radical.vc";

const Company = Schema.Struct({
  link: Schema.String,
  title: Schema.Struct({ rendered: Schema.String }),
});

const FIRM = investor("Radical Ventures", SITE);

export const radical: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const [grid, companies, board] = yield* Effect.all(
      [
        fetchText(`${SITE}/portfolio/`),
        wordpress(SITE, "company", "link,title", Company),
        getro(816),
      ],
      { concurrency: "unbounded" }
    );
    const $ = load(grid);
    const shown = new Map(
      $("a.portfolio-item")
        .toArray()
        .map((card) => [
          $(card).attr("href"),
          statusOf($(card).find(".exited-tag").text()),
        ])
    );
    return yield* withSiteOnly(
      FIRM.slug,
      board,
      companies
        .filter(({ link }) => shown.has(link))
        .map(({ link, title }) => ({
          key: link,
          name: text(title.rendered),
          status: shown.get(link),
        })),
      linkOn(".co-meta-item-web a")
    );
  }),
};
