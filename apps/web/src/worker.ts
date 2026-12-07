import { Effect, Layer } from "effect";
import { FetchHttpClient, HttpClient, HttpRouter } from "effect/http";
import { HtmlServer } from "effect/ui/html";

import { pages } from "./pages.ts";

interface Env {
  readonly ASSETS: { readonly fetch: typeof fetch };
}

// The assets binding answers any hostname; only the path matters.
const ORIGIN = "https://assets";

const serve = ({ ASSETS }: Env) => {
  const Assets = Layer.effect(
    HttpClient.HttpClient,
    Effect.map(HttpClient.HttpClient, (client) =>
      client.pipe(
        HttpClient.filterStatusOk,
        HttpClient.transformResponse(
          Effect.provideService(FetchHttpClient.Fetch, (input, init) =>
            ASSETS.fetch(input, init)
          )
        )
      )
    )
  ).pipe(Layer.provide(FetchHttpClient.layer));

  // The built `index.html` is the template every page is rendered into.
  const Pages = Layer.unwrap(
    HttpClient.get(`${ORIGIN}/index.html`).pipe(
      Effect.flatMap((response) => response.text),
      Effect.map((template) =>
        pages({
          document: (rendered) => HtmlServer.document(template, rendered),
          origin: ORIGIN,
        })
      ),
      Effect.orDie
    )
  );

  return HttpRouter.toWebHandler(Pages.pipe(Layer.provide(Assets)), {
    disableLogger: true,
  });
};

let web: ReturnType<typeof serve> | undefined;

/** The production entry: Cloudflare serves files itself and sends the rest here. */
export default {
  fetch: (request: Request, env: Env) => {
    web ??= serve(env);
    return web.handler(request);
  },
};
