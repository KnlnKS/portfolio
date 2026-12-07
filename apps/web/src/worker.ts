import { Context } from "effect";
import { FetchHttpClient } from "effect/http";

import { handler } from "../dist/server/index.js";

interface Env {
  readonly ASSETS: { readonly fetch: typeof fetch };
}

export default {
  fetch: (request: Request, { ASSETS }: Env) =>
    handler(
      request,
      Context.make(FetchHttpClient.Fetch, (input, init) =>
        ASSETS.fetch(input, init)
      )
    ),
};
