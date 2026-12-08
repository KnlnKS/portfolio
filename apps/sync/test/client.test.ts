import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Layer, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { answering, sendingAgain } from "../src/client.ts";
import { fetchJsonCached, fetchText } from "../src/http.ts";
import { memory, refuse } from "./support.ts";

const URL = "https://source.example/pets";

const scripted = (
  answer: (times: number, url: string) => Effect.Effect<Response>
): { client: HttpClient.HttpClient; sent: Map<string, number> } => {
  const sent = new Map<string, number>();
  return {
    client: HttpClient.make((request, url) => {
      const times = (sent.get(url.href) ?? 0) + 1;
      sent.set(url.href, times);
      return Effect.map(answer(times, url.href), (response) =>
        HttpClientResponse.fromWeb(request, response)
      );
    }),
    sent,
  };
};

const Pet = Schema.Struct({ name: Schema.String });

describe("sendingAgain", () => {
  it.effect(
    "asks again when a kept answer's revalidation has not answered in two seconds, and nothing else",
    () =>
      Effect.gen(function* hedged() {
        const { client, sent } = scripted((times, url) => {
          if (url !== URL || times === 2) {
            return Effect.never;
          }
          return Effect.succeed(
            times === 1
              ? Response.json({ name: "Rex" }, { headers: { etag: '"v1"' } })
              : refuse(304)
          );
        });
        const layers = Layer.mergeAll(
          Layer.succeed(
            HttpClient.HttpClient,
            HttpClient.filterStatusOk(sendingAgain(client))
          ),
          memory().layer
        );
        yield* fetchJsonCached(URL, Pet).pipe(Effect.provide(layers));
        const board = yield* fetchJsonCached(URL, Pet).pipe(
          Effect.provide(layers),
          Effect.forkChild
        );
        yield* fetchJsonCached(`${URL}/new`, Pet).pipe(
          Effect.provide(layers),
          Effect.forkChild
        );

        yield* TestClock.adjust("1999 millis");
        expect(Object.fromEntries(sent)).toStrictEqual({
          [URL]: 2,
          [`${URL}/new`]: 1,
        });
        yield* TestClock.adjust("1 millis");
        expect(yield* Fiber.join(board)).toStrictEqual({ name: "Rex" });
        yield* TestClock.adjust("1 minute");
        expect(Object.fromEntries(sent)).toStrictEqual({
          [URL]: 3,
          [`${URL}/new`]: 1,
        });
      })
  );
});

const asking = (
  url: string,
  answer: (times: number) => Effect.Effect<Response>
) =>
  Effect.gen(function* asked() {
    const { client, sent } = scripted(answer);
    const failure = yield* Effect.flip(fetchText(url)).pipe(
      Effect.provide(Layer.succeed(HttpClient.HttpClient, answering(client))),
      Effect.forkChild
    );
    yield* TestClock.adjust("10 minutes");
    return {
      status: (yield* Fiber.join(failure)).status,
      times: sent.get(url),
    };
  });

const busy = () => Effect.succeed(refuse(429));

describe("answering", () => {
  it.effect("asks a source that never answers once, for a minute", () =>
    Effect.gen(function* hung() {
      expect(yield* asking(URL, () => Effect.never)).toStrictEqual({
        status: null,
        times: 1,
      });
    })
  );

  it.effect("asks a source that keeps refusing six times", () =>
    Effect.gen(function* refused() {
      expect(yield* asking(URL, busy)).toStrictEqual({ status: 429, times: 6 });
    })
  );
});
