import { Effect, Layer, Scheduler, Schema } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";

import { App } from "./app.ts";
import { Catalog } from "./catalog.ts";
import { Data, download, startedOr } from "./data.ts";
import { AppRoute } from "./routes.ts";

const decodeState = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
);

const inATaskOfItsOwn = Effect.yieldNow;

export const hydrate = (
  awake: () => void,
  index: string | undefined,
  started: Map<string, Promise<Response>>
) => {
  const root = document.querySelector("#app");
  const script = document.querySelector<HTMLElement>("#state");
  const send = startedOr(started, FetchHttpClient.Fetch);
  return root && script
    ? Layer.effectDiscard(
        Effect.gen(function* adopt() {
          const json = script.dataset.src
            ? yield* download(send, script.dataset.src, (response) =>
                response.text()
              )
            : script.textContent;
          const state = yield* decodeState(json);
          yield* inATaskOfItsOwn;
          const app = yield* HtmlHydrate.hydrateEffect(
            App,
            Router.props(AppRoute),
            root,
            state
          ).pipe(
            Effect.provideService(
              Scheduler.Scheduler,
              new Scheduler.MixedScheduler("sync")
            )
          );
          yield* app.adopted;
          while (app.model()?.live !== true) {
            yield* inATaskOfItsOwn;
          }
          yield* inATaskOfItsOwn;
          awake();
        })
      ).pipe(
        Layer.provide(Catalog.layerIndex(index)),
        Layer.provide(Data.layer(send)),
        Layer.provide(BrowserRouter.layer({ routes: AppRoute })),
        Layer.launch,
        Effect.runFork
      )
    : undefined;
};
