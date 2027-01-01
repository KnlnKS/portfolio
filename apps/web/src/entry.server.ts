import { Effect, Layer, Option } from "effect";
import { FetchHttpClient, HttpRouter, HttpServerRequest } from "effect/http";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data } from "./data.ts";
import { Posting } from "./posting.ts";
import { AppRoute } from "./routes.ts";
import { statusOf } from "./ui/page.ts";

const fromRequestedSite = Effect.zipWith(
  Effect.serviceOption(HttpServerRequest.HttpServerRequest),
  FetchHttpClient.Fetch,
  (request, send) => {
    const { origin } = new URL(Option.getOrThrow(request).originalUrl);
    return (path: string, init: RequestInit) => send(`${origin}${path}`, init);
  }
);

const pages = layerHttp(App, {
  budget: "3 seconds",
  document,
  routes: AppRoute,
  status: (_, rendered) => statusOf(rendered),
});

export default Layer.merge(pages, Posting).pipe(
  Layer.provide(Catalog.layerFirstPage),
  Layer.provide(Data.layer(fromRequestedSite)),
  Layer.provide(HttpRouter.disableLogger)
);

export const prerender: readonly string[] = [];
