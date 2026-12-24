import { Effect, Layer, Option } from "effect";
import { FetchHttpClient, HttpRouter, HttpServerRequest } from "effect/http";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data } from "./data.ts";
import { AppRoute } from "./routes.ts";
import { statusOf } from "./ui/page.ts";

const requestedSite = Effect.map(
  Effect.serviceOption(HttpServerRequest.HttpServerRequest),
  (request) => new URL(Option.getOrThrow(request).originalUrl).origin
);

export default layerHttp(App, {
  budget: "3 seconds",
  document,
  routes: AppRoute,
  status: (_, rendered) => statusOf(rendered),
}).pipe(
  Layer.provide(Catalog.layerFirstPage),
  Layer.provide(Data.layer(requestedSite)),
  Layer.provide([FetchHttpClient.layer, HttpRouter.disableLogger])
);

export const prerender: readonly string[] = [];
