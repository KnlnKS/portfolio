import { Array as Arr, Effect, Schema } from "effect";

import { capture, fetchJson, fetchText, maybe } from "../http.ts";
import { investor, statusOf } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const PAGE = "https://www.ycombinator.com/companies";
const QUERIES = 50;

const Results = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      facets: maybe(
        Schema.Struct({ batch: Schema.Record(Schema.String, Schema.Number) })
      ),
      hits: Schema.Array(
        Schema.Struct({
          isHiring: maybe(Schema.Boolean),
          name: Schema.String,
          one_liner: maybe(Schema.String),
          slug: Schema.String,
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
            attributesToRetrieve: [
              "isHiring",
              "name",
              "one_liner",
              "slug",
              "status",
              "website",
            ],
            facetFilters: [`batch:${batch}`],
            hitsPerPage: 1000,
          }))
        )
    );
    return results.flat().flatMap(({ hits }) =>
      hits.map(({ isHiring, name, one_liner, slug, status, website }) => ({
        description: one_liner,
        hints: isHiring
          ? [`https://www.workatastartup.com/companies/${slug}`]
          : [],
        name,
        status: statusOf(status),
        website,
      }))
    );
  }),
};
