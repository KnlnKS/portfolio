import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";

export const sanity = <A>(
  project: string,
  query: string,
  schema: Schema.Codec<A, unknown>
) =>
  fetchJson(
    `https://${project}.apicdn.sanity.io/v2023-08-01/data/query/production?query=${encodeURIComponent(query)}`,
    Schema.Struct({ result: schema })
  ).pipe(Effect.map(({ result }) => result));
