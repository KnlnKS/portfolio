import { Array as Arr, Effect, Schema, String as Str } from "effect";

import { capture, fetchJson, fetchText, maybe } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const PAGE = "https://www.ycombinator.com/companies";
// Algolia answers at most 1,000 hits per query and 50 queries per request,
// so the directory is read one batch at a time.
const QUERIES = 50;

const Results = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      facets: maybe(
        Schema.Struct({ batch: Schema.Record(Schema.String, Schema.Number) })
      ),
      hits: Schema.Array(
        Schema.Struct({
          name: Schema.String,
          one_liner: maybe(Schema.String),
          status: Schema.Literals(["Active", "Public", "Inactive", "Acquired"]),
          website: maybe(Schema.String),
        })
      ),
    })
  ),
});

const search = (key: string, queries: readonly object[]) =>
  fetchJson("https://45bwzj1sgc-dsn.algolia.net/1/indexes/*/queries", Results, {
    body: {
      requests: queries.map((query) => ({
        indexName: "YCCompany_production",
        ...query,
      })),
    },
    headers: {
      "x-algolia-api-key": key,
      "x-algolia-application-id": "45BWZJ1SGC",
    },
  }).pipe(Effect.map(({ results }) => results));

export const yCombinator: VcConnector = {
  investor: investor("Y Combinator", "https://www.ycombinator.com"),
  portfolio: Effect.gen(function* portfolio() {
    // The page's search key expires within two days.
    const key = yield* capture(
      PAGE,
      yield* fetchText(PAGE),
      /AlgoliaOpts = \{[^}]*"key":"([^"]+)"/u
    );
    const directory = yield* search(key, [
      { facets: ["batch"], hitsPerPage: 0 },
    ]);
    const batches = directory.flatMap(({ facets }) =>
      Object.keys(facets?.batch ?? {})
    );
    const results = yield* Effect.forEach(
      Arr.chunksOf(batches, QUERIES),
      (chunk) =>
        search(
          key,
          chunk.map((batch) => ({
            attributesToHighlight: [],
            attributesToRetrieve: ["name", "one_liner", "status", "website"],
            facetFilters: [`batch:${batch}`],
            hitsPerPage: 1000,
          }))
        )
    );
    return results.flat().flatMap(({ hits }) =>
      hits.map(({ name, one_liner, status, website }) => ({
        description: one_liner ?? undefined,
        name,
        status: Str.toLowerCase(status),
        website: website ?? undefined,
      }))
    );
  }),
};
