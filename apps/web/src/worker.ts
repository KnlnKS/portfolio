import { Context } from "effect";
import { FetchHttpClient } from "effect/http";

import { handler } from "../dist/server/index.js";
import { prerenderedFor } from "./pages.ts";

interface Env {
  readonly ASSETS: { readonly fetch: typeof fetch };
}

export default {
  fetch: (request: Request, { ASSETS }: Env) => {
    const render = () =>
      handler(
        request,
        Context.make(FetchHttpClient.Fetch, (input, init) =>
          ASSETS.fetch(input, init)
        )
      );
    const page = prerenderedFor(request);
    return page
      ? ASSETS.fetch(page).then((served) => (served.ok ? served : render()))
      : render();
  },
};
