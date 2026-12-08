import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, paged } from "../http.ts";
import { investor, withSiteOnly } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const API = "https://www.insightpartners.com/wp-json/insight/v1";
const PAGE = 12;

const twice = <A>(schema: Schema.Codec<A, unknown>) =>
  Schema.fromJsonString(schema);

const List = twice(
  Schema.Struct({
    max: Schema.Number,
    rows: Schema.Array(
      Schema.Struct({ id: Schema.Number, name: Schema.String })
    ),
  })
);
const Detail = twice(Schema.Struct({ content: Schema.String }));

const companies = (filter = "") =>
  paged(
    (page) =>
      fetchJson(`${API}/get-companies?page=${page + 1}&sort=az${filter}`, List),
    (first) => Math.ceil(first.max / PAGE)
  ).pipe(Effect.map((lists) => lists.flatMap(({ rows }) => rows)));

const website = (id: string) =>
  fetchJson(`${API}/get-company-content?id=${id}&detail=true`, Detail).pipe(
    Effect.map(({ content }) =>
      load(content)(".partnership-content__social a").first().attr("href")
    )
  );

const FIRM = investor("Insight Partners", "https://www.insightpartners.com");

export const insight: VcConnector = {
  investor: FIRM,
  portfolio: Effect.gen(function* portfolio() {
    const held = new Set(
      (yield* companies("&status=Current%20Investment")).map(({ id }) => id)
    );
    return yield* withSiteOnly(
      FIRM.slug,
      yield* getro(246),
      (yield* companies()).map(({ id, name }) => ({
        key: String(id),
        name,
        status: held.has(id) ? ("active" as const) : ("exited" as const),
      })),
      website
    );
  }),
};
