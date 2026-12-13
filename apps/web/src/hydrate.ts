import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data } from "./data.ts";
import { AppRoute } from "./routes.ts";

export const hydrate = () => {
  const root = document.querySelector("#app");
  const state = document.querySelector("#state")?.textContent;
  return root && state
    ? HtmlHydrate.hydrate(
        App,
        Router.props(AppRoute),
        root,
        Schema.decodeSync(
          Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
        )(state)
      ).pipe(
        Layer.provide(Catalog.layerIndex),
        Layer.provide(Data.layer(Effect.succeed(""))),
        Layer.provide([
          BrowserRouter.layer({ routes: AppRoute }),
          FetchHttpClient.layer,
        ]),
        Layer.launch,
        Effect.runFork
      )
    : undefined;
};
