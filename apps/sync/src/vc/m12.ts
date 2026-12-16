import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, fetchText, parseJson } from "../http.ts";
import { investor, stageStatus } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";
import { termIn, wordpress } from "./wordpress.ts";

const SITE = "https://m12.vc";
const GRID = `${SITE}/portfolio/`;

const Nav = Schema.Struct({
  query: Schema.Json,
  widget_settings: Schema.Json,
});
const More = Schema.Struct({ data: Schema.Struct({ html: Schema.String }) });
const Post = Schema.Struct({
  class_list: Schema.Array(Schema.String),
  id: Schema.Int,
});

const fields = (value: Schema.Json, key: string): [string, string][] => {
  if (value === null) {
    return [[key, ""]];
  }
  return typeof value === "object"
    ? Object.entries(value).flatMap(([inner, item]) =>
        fields(item, `${key}[${inner}]`)
      )
    : [[key, String(value)]];
};

export const formOf = (values: Schema.JsonObject) =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => fields(value, key))
  );

const cards = (html: string) => {
  const $ = load(html);
  return $(".jet-listing-grid__item")
    .toArray()
    .map((card) => ({
      id: Number($(card).attr("data-post-id")),
      name: $(card).find(".elementor-heading-title").first().text().trim(),
      website: $(card).find('a:contains("Visit website")').attr("href"),
    }));
};

const grid = Effect.gen(function* grid() {
  const $ = load(yield* fetchText(GRID));
  const items = $(".jet-listing-grid__items[data-nav]").first();
  const nav = yield* parseJson(GRID, Nav)(items.attr("data-nav") ?? "");
  const form = formOf(nav);
  const rest = yield* Effect.forEach(
    Array.from(
      { length: Number(items.attr("data-pages") ?? 1) - 1 },
      (_, at) => at + 2
    ),
    (page) =>
      fetchJson(`${SITE}/wp-admin/admin-ajax.php`, More, {
        form: {
          ...form,
          action: "jet_engine_ajax",
          handler: "listing_load_more",
          page: String(page),
        },
      }),
    { concurrency: 4 }
  );
  return [items.toString(), ...rest.map(({ data }) => data.html)].flatMap(
    cards
  );
});

export const m12Status = (stage = "") =>
  stage === "exited" ? undefined : stageStatus(stage);

export const m12: VcConnector = {
  investor: investor("M12", SITE),
  portfolio: Effect.zipWith(
    grid,
    wordpress(SITE, "portfolio", "id,class_list", Post),
    (shown, posts) => {
      const stages = new Map(
        posts.map(({ class_list, id }) => [id, termIn(class_list, "stage")])
      );
      return shown.map(({ id, name, website }): PortfolioCompany => ({
        name,
        status: m12Status(stages.get(id)),
        website,
      }));
    },
    { concurrent: true }
  ),
};
