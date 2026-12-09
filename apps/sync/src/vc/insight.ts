import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, paged } from "../http.ts";
import { investor, lookedUp, withBoard } from "./connector.ts";
import type { Listed, VcConnector } from "./connector.ts";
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
    (first) => first.max / PAGE
  ).pipe(Effect.map((lists) => lists.flatMap(({ rows }) => rows)));

const website = (id: string) =>
  fetchJson(`${API}/get-company-content?id=${id}&detail=true`, Detail).pipe(
    Effect.map(({ content }) =>
      load(content)(".partnership-content__social a").first().attr("href")
    )
  );

const HELD = "&status=Current%20Investment";

const firm = investor("Insight Partners", "https://www.insightpartners.com");

export const insight: VcConnector = {
  investor: firm,
  portfolio: withBoard(
    lookedUp(firm, {
      listed: Effect.zipWith(
        companies(),
        companies(HELD),
        (all, held) => {
          const current = new Set(held.map(({ id }) => id));
          return all.map(({ id, name }): Listed => ({
            key: String(id),
            name,
            status: current.has(id) ? "active" : "exited",
          }));
        },
        { concurrent: true }
      ),
      website,
    }),
    getro(246)
  ),
};
