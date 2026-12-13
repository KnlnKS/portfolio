import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data } from "./data.ts";
import { AppRoute } from "./routes.ts";

const decodeState = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
);

const readState = (script: HTMLElement) =>
  script.dataset.src
    ? HttpClient.get(script.dataset.src).pipe(
        Effect.flatMap((response) => response.text)
      )
    : Effect.succeed(script.textContent);

const inATaskOfItsOwn = Effect.yieldNow;

export const hydrate = (adopted: () => void) => {
  const root = document.querySelector("#app");
  const script = document.querySelector<HTMLElement>("#state");
  return root && script
    ? Layer.effectDiscard(
        readState(script).pipe(
          Effect.flatMap(decodeState),
          Effect.tap(inATaskOfItsOwn),
          Effect.flatMap((state) =>
            HtmlHydrate.hydrateEffect(App, Router.props(AppRoute), root, state)
          ),
          Effect.flatMap((app) => app.adopted),
          Effect.andThen(Effect.sync(adopted))
        )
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
