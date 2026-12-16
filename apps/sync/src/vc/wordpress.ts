import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";

const PAGE = 100;

export const wordpress = Effect.fn("wordpress")(function* wordpress<A>(
  site: string,
  type: string,
  fields: string,
  post: Schema.Codec<A, unknown>
) {
  const posts: A[] = [];
  for (let page = 1; ; page += 1) {
    const batch = yield* fetchJson(
      `${site}/wp-json/wp/v2/${type}?per_page=${PAGE}&page=${page}&_fields=${fields}`,
      Schema.Array(post)
    ).pipe(
      Effect.catchIf(
        (error) => error.status === 400 && page > 1,
        () => Effect.succeed([])
      )
    );
    posts.push(...batch);
    if (batch.length < PAGE) {
      return posts;
    }
  }
});

export const termIn = (classes: readonly string[], taxonomy: string) =>
  classes
    .find((name) => name.startsWith(`${taxonomy}-`))
    ?.slice(taxonomy.length + 1);
