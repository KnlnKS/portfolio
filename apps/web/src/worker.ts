import { Context, Effect } from "effect";
import { FetchHttpClient } from "effect/http";

import { handler } from "../dist/server/index.js";
import { dispatchSync } from "./dispatch.ts";
import { prerenderedFor } from "./pages.ts";

interface Env {
  readonly ASSETS: { readonly fetch: typeof fetch };
  readonly SYNC_DISPATCH_TOKEN: string;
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
  scheduled: (_: unknown, { SYNC_DISPATCH_TOKEN }: Env) =>
    Effect.runPromise(
      dispatchSync(SYNC_DISPATCH_TOKEN).pipe(
        Effect.provide(FetchHttpClient.layer)
      )
    ),
};
