import { describe, expect, it } from "@effect/vitest";
import { Clock, Data, Effect, Fiber, Layer, Schema } from "effect";
import { HttpClient, HttpClientError, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { answering, discoveryPace, sendingAgain } from "../src/client.ts";
import { SentAgainAfter, fetchJsonCached, fetchText } from "../src/http.ts";
import { memory, refuse } from "./support.ts";

const URL = "https://source.example/pets";

class Unreachable extends Data.TaggedError("Unreachable")<{
  readonly code: string;
}> {}

const scripted = (
  answer: (times: number, url: string) => Effect.Effect<Response, Unreachable>
): { client: HttpClient.HttpClient; sent: Map<string, number> } => {
  const sent = new Map<string, number>();
  return {
    client: HttpClient.make((request, url) => {
      const times = (sent.get(url.href) ?? 0) + 1;
      sent.set(url.href, times);
      return answer(times, url.href).pipe(
        Effect.map((response) => HttpClientResponse.fromWeb(request, response)),
        Effect.mapError(
          ({ code }) =>
            new HttpClientError.HttpClientError({
              reason: new HttpClientError.TransportError({
                cause: new TypeError("fetch failed", {
                  cause: Object.assign(new Error(code), { code }),
                }),
                request,
              }),
            })
        )
      );
    }),
    sent,
  };
};

const Pet = Schema.Struct({ name: Schema.String });

describe("sendingAgain", () => {
  it.effect(
    "a fast refusal on the second request cannot discard the first answer",
    () =>
      Effect.gen(function* original() {
        const { client } = scripted((times) =>
          times === 1
            ? Effect.delay(Effect.succeed(new Response("jobs")), "6 seconds")
            : Effect.succeed(refuse(403))
        );
        const page = yield* fetchText(URL).pipe(
          Effect.provideService(SentAgainAfter, "5 seconds"),
          Effect.provideService(
            HttpClient.HttpClient,
            HttpClient.filterStatusOk(sendingAgain(client))
          ),
          Effect.result,
          Effect.forkChild
        );
        yield* TestClock.adjust("6 seconds");
        expect(yield* Fiber.join(page)).toMatchObject({ success: "jobs" });
      })
  );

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

const asking = Effect.fnUntraced(function* asking(
  url: string,
  answer: (times: number) => Effect.Effect<Response, Unreachable>
) {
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

const failingWith = (code: string) => () =>
  Effect.fail(new Unreachable({ code }));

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

  it.effect(
    "asks a host with no address or a bad certificate once, and one that hung up six times",
    () =>
      Effect.gen(function* unreachable() {
        const once = { status: null, times: 1 };
        expect(yield* asking(URL, failingWith("ENOTFOUND"))).toStrictEqual(
          once
        );
        expect(
          yield* asking(URL, failingWith("CERT_HAS_EXPIRED"))
        ).toStrictEqual(once);
        expect(yield* asking(URL, failingWith("ECONNRESET"))).toStrictEqual({
          status: null,
          times: 6,
        });
      })
  );

  it.effect(
    "keeps discovery below 500 Greenhouse requests a minute without slowing other hosts or timing out queued requests",
    () =>
      Effect.gen(function* paced() {
        const board = "https://boards-api.greenhouse.io/v1/boards/acme/jobs";
        const { client, sent } = scripted(() =>
          Effect.succeed(new Response("ok"))
        );
        const ask = (url: string) =>
          Effect.forEach(Array.from({ length: 1000 }), () => fetchText(url), {
            concurrency: "unbounded",
          }).pipe(
            Effect.provide(
              Layer.succeed(HttpClient.HttpClient, answering(client))
            ),
            Effect.forkChild
          );
        const boards = yield* ask(board).pipe(discoveryPace);
        yield* ask(URL);
        yield* TestClock.adjust("1 minute");
        expect(Object.fromEntries(sent)).toStrictEqual({
          [URL]: 1000,
          [board]: 495,
        });
        yield* TestClock.adjust("3 minutes");
        expect(yield* Fiber.join(boards)).toHaveLength(1000);
      })
  );

  it.effect(
    "asks Greenhouse nothing for a minute after it refuses, and loses no request to the refusal",
    () =>
      Effect.gen(function* refusedOnce() {
        const board = "https://boards-api.greenhouse.io/v1/boards/acme/jobs";
        let refusing = 0;
        const { client, sent } = scripted((times) =>
          Effect.map(Clock.currentTimeMillis, (now) => {
            if (times === 3) {
              refusing = now + 60_000;
            }
            return now < refusing ? refuse(429) : new Response("ok");
          })
        );
        const answers = yield* Effect.forEach(
          Array.from({ length: 10 }),
          () => fetchText(board),
          { concurrency: "unbounded" }
        ).pipe(
          Effect.provide(
            Layer.succeed(HttpClient.HttpClient, answering(client))
          ),
          Effect.forkChild
        );
        yield* TestClock.adjust("5 seconds");
        const before = sent.get(board);
        yield* TestClock.adjust("50 seconds");
        expect(sent.get(board)).toBe(before);
        yield* TestClock.adjust("1 minute");
        expect(yield* Fiber.join(answers)).toStrictEqual(
          Array.from({ length: 10 }, () => "ok")
        );
      })
  );
});
