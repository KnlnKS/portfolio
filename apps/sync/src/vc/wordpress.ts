import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";

const PAGE = 100;

/** Every post of a custom type from a WordPress site's REST API. */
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
      // Asking for the page after an exactly full last page is a 400.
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
