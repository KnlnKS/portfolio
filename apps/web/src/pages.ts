import { Layer } from "effect";
import type { HtmlServer } from "effect/ui/html";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data } from "./data.ts";
import { AppRoute } from "./routes.ts";

/** Server-rendered pages, reading the snapshot from `origin`. */
export const pages = (options: {
  readonly document: (rendered: HtmlServer.Rendered<unknown>) => string;
  readonly origin: string;
}) =>
  layerHttp(App, {
    budget: "3 seconds",
    document: options.document,
    routes: AppRoute,
  }).pipe(
    Layer.provide(Catalog.layerFirstPage),
    Layer.provide(Data.layer(options.origin))
  );
