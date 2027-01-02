import { Context, Effect } from "effect";
import { FetchHttpClient } from "effect/http";

import { handler } from "../dist/server/index.js";
import { assetRequest, served } from "./assets.ts";
import { dispatchSync } from "./dispatch.ts";
import { serveJobIndex } from "./job-index.ts";
import { prerenderedFor } from "./pages.ts";

interface Env {
  readonly ASSETS: { readonly fetch: typeof fetch };
  readonly SYNC_DISPATCH_TOKEN: string;
}

export default {
  fetch: (request: Request, { ASSETS }: Env) => {
    const index = serveJobIndex(request, ASSETS);
    if (index) {
      return index;
    }
    const render = () =>
      handler(
        request,
        Context.make(FetchHttpClient.Fetch, (input, init) =>
          ASSETS.fetch(input, init)
        )
      );
    const page = prerenderedFor(request);
    return page
      ? ASSETS.fetch(page, assetRequest(request)).then((asset) =>
          served(asset) ? asset : render()
        )
      : render();
  },
  scheduled: (_: unknown, { SYNC_DISPATCH_TOKEN }: Env) =>
    Effect.runPromise(
      dispatchSync(SYNC_DISPATCH_TOKEN).pipe(
        Effect.provide(FetchHttpClient.layer)
      )
    ),
};
