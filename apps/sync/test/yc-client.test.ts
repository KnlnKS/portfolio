import { describe, expect, it } from "@effect/vitest";
import { Clock, Effect, Fiber, Layer } from "effect";
import { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { answering } from "../src/client.ts";
import { fetchText } from "../src/http.ts";
import { Store } from "../src/store.ts";
import { ycRequests } from "../src/yc-client.ts";
import { memory, web } from "./support.ts";

const URL = "https://www.ycombinator.com/companies/acme/jobs";
const live = (
  client: HttpClient.HttpClient,
  store: ReturnType<typeof memory>
) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.map(Effect.flatMap(Store, ycRequests), (control) =>
      answering(client, control)
    )
  ).pipe(Layer.provide(store.layer));

describe("ycRequests", () => {
  it.effect(
    "resets the fallback cooldown after recovery while keeping learned request spacing",
    Effect.fnUntraced(function* recovered() {
      const times: number[] = [];
      const site = web(
        () =>
          new Response(null, {
            status: times.length === 1 || times.length === 3 ? 429 : 200,
          })
      );
      const client = HttpClient.transform(site.client, (response) =>
        Effect.gen(function* timed() {
          times.push(yield* Clock.currentTimeMillis);
          return yield* response;
        })
      );
      const run = yield* Effect.forEach([1, 2, 3], () => fetchText(URL)).pipe(
        Effect.provide(live(client, memory())),
        Effect.forkChild
      );
      yield* TestClock.adjust("5 minutes");
      yield* Fiber.join(run);
      expect(times).toStrictEqual([0, 60_000, 61_000, 121_000, 123_000]);
    })
  );

  it.effect(
    "backs off exponentially when YC omits Retry-After and carries learned pacing into the next client",
    Effect.fnUntraced(function* exponential() {
      const store = memory();
      const times: number[] = [];
      const site = web(
        () => new Response(null, { status: times.length < 3 ? 429 : 200 })
      );
      const client = HttpClient.transform(site.client, (response) =>
        Effect.gen(function* timed() {
          times.push(yield* Clock.currentTimeMillis);
          return yield* response;
        })
      );
      const run = yield* fetchText(URL).pipe(
        Effect.provide(live(client, store)),
        Effect.forkChild
      );
      yield* TestClock.adjust("4 minutes");
      yield* Fiber.join(run);
      expect(times).toStrictEqual([0, 60_000, 180_000]);
      const resumed = yield* Effect.forEach([1, 2], () => fetchText(URL)).pipe(
        Effect.provide(live(client, store)),
        Effect.forkChild
      );
      yield* TestClock.adjust("3 seconds");
      yield* Fiber.join(resumed);
      expect(times.slice(-2)).toStrictEqual([240_000, 242_000]);
    })
  );

  it.effect(
    "allows four concurrent YC requests, with no delay while healthy and no constraint on other hosts",
    Effect.fnUntraced(function* bounded() {
      let active = 0;
      let peak = 0;
      let sent = 0;
      const site = web(() => new Response("ok"));
      const client = HttpClient.transform(site.client, (response, request) =>
        Effect.gen(function* responseAfter() {
          if (request.url.startsWith(URL)) {
            active += 1;
            sent += 1;
            peak = Math.max(peak, active);
            yield* Effect.sleep("1 second");
            active -= 1;
          }
          return yield* response;
        })
      );
      const layer = live(client, memory());
      const run = yield* Effect.forEach(
        Array.from({ length: 12 }),
        () => fetchText(URL),
        { concurrency: "unbounded" }
      ).pipe(Effect.provide(layer), Effect.forkChild);
      yield* TestClock.adjust("0 seconds");
      expect(sent).toBe(4);
      expect(
        yield* fetchText("https://example.com").pipe(Effect.provide(layer))
      ).toBe("ok");
      yield* TestClock.adjust("3 seconds");
      expect(yield* Fiber.join(run)).toHaveLength(12);
      expect(peak).toBe(4);
    })
  );

  it.effect.each(["120", "Thu, 01 Jan 1970 00:02:00 GMT"])(
    "shares Retry-After %s across callers and restarts, then recovers after sustained success",
    Effect.fnUntraced(function* cooldown(retryAfter) {
      const store = memory();
      const times: number[] = [];
      let busy = true;
      const site = web(() =>
        busy
          ? new Response(null, {
              status: 429,
              headers: { "retry-after": retryAfter },
            })
          : new Response("ok")
      );
      const client = HttpClient.transform(site.client, (response) =>
        Effect.gen(function* timed() {
          times.push(yield* Clock.currentTimeMillis);
          return yield* response;
        })
      );
      const run = yield* Effect.forEach(
        [1, 2, 3, 4, 5, 6],
        () => fetchText(URL),
        { concurrency: "unbounded" }
      ).pipe(Effect.provide(live(client, store)), Effect.forkChild);
      yield* TestClock.adjust("1 second");
      expect(times.length).toBeGreaterThan(0);
      expect(times.length).toBeLessThanOrEqual(4);
      const before = times.length;
      yield* TestClock.adjust("118 seconds");
      expect(times).toHaveLength(before);
      yield* Fiber.interrupt(run);
      busy = false;
      const later = yield* Effect.forEach(Array.from({ length: 102 }), () =>
        fetchText(URL)
      ).pipe(Effect.provide(live(client, store)), Effect.forkChild);
      yield* TestClock.adjust("1 second");
      expect(times.at(-1)).toBe(120_000);
      yield* TestClock.adjust("2 minutes");
      expect(yield* Fiber.join(later)).toHaveLength(102);
      expect((times.at(-1) ?? 0) - (times.at(-2) ?? 0)).toBe(750);
    })
  );
});
