import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data, download } from "./data.ts";
import { AppRoute } from "./routes.ts";

const decodeState = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
);

const readState = (script: HTMLElement) =>
  script.dataset.src
    ? download(FetchHttpClient.Fetch, script.dataset.src, (response) =>
        response.text()
      )
    : Effect.succeed(script.textContent);

const inATaskOfItsOwn = Effect.yieldNow;

const listAt = new Map<string, keyof typeof Catalog.Service>([
  [AppRoute.Companies.href(), "companies"],
  [AppRoute.Jobs.href(), "jobs"],
]);

const listTouched = (touched: AbortSignal) => {
  const list = listAt.get(location.pathname);
  return list === undefined || navigator.connection?.saveData
    ? Effect.never
    : Effect.callback<typeof list>((resume) => {
        const answer = () => {
          resume(Effect.succeed(list));
        };
        if (touched.aborted) {
          answer();
        } else {
          touched.addEventListener("abort", answer);
        }
      });
};

export const hydrate = (awake: () => void, touched: AbortSignal) => {
  const root = document.querySelector("#app");
  const script = document.querySelector<HTMLElement>("#state");
  return root && script
    ? Layer.effectDiscard(
        Effect.gen(function* adopt() {
          const json = yield* readState(script);
          const state = yield* decodeState(json);
          yield* inATaskOfItsOwn;
          const app = yield* HtmlHydrate.hydrateEffect(
            App,
            Router.props(AppRoute),
            root,
            state
          );
          yield* app.adopted;
          while (app.model()?.live !== true) {
            yield* inATaskOfItsOwn;
          }
          yield* inATaskOfItsOwn;
          awake();
        })
      ).pipe(
        Layer.provide(Catalog.layerIndex(listTouched(touched))),
        Layer.provide(Data.layer(FetchHttpClient.Fetch)),
        Layer.provide(BrowserRouter.layer({ routes: AppRoute })),
        Layer.launch,
        Effect.runFork
      )
    : undefined;
};
