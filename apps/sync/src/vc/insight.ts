import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchJson, paged } from "../http.ts";
import { remembered } from "../store.ts";
import { squash } from "../url.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";

const API = "https://www.insightpartners.com/wp-json/insight/v1";
// Fixed by the server.
const PAGE = 12;

// Every route answers with JSON that is itself a JSON-encoded string.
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

const website = (id: string) =>
  fetchJson(`${API}/get-company-content?id=${id}&detail=true`, Detail).pipe(
    Effect.map(({ content }) =>
      load(content)(".partnership-content__social a").first().attr("href")
    )
  );

export const insight: VcConnector = {
  investor: investor("Insight Partners", "https://www.insightpartners.com"),
  portfolio: Effect.gen(function* portfolio() {
    const board = yield* getro(246);
    const onBoard = new Set(board.map(({ name }) => squash(name)));
    const lists = yield* paged(
      (page) =>
        fetchJson(`${API}/get-companies?page=${page + 1}&sort=az`, List),
      (first) => Math.ceil(first.max / PAGE)
    );
    // The site lists names only; a website costs one request per company,
    // so only companies the job board does not already cover are looked up.
    const rest = lists
      .flatMap(({ rows }) => rows)
      .filter(({ name }) => !onBoard.has(squash(name)));
    const websites = yield* remembered(
      "insight",
      rest.map(({ id }) => String(id)),
      website
    );
    return [
      ...board,
      ...rest.map(({ id, name }) => ({
        name,
        website: websites[id] ?? undefined,
      })),
    ];
  }),
};
