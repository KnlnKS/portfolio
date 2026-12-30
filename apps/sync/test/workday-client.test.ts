import { expect, it } from "@effect/vitest";
import { DateTime, Effect, Fiber, Schema } from "effect";
import { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { withFallback } from "../src/browser-transport.ts";
import { fetchText } from "../src/http.ts";
import { Store } from "../src/store.ts";
import { workdayRequests } from "../src/workday-client.ts";
import { web, memory, refuse } from "./support.ts";

const board = "https://acme.wd1.myworkdayjobs.com/jobs";
const other = "https://wd5.myworkdaysite.com/recruiting/other/jobs";

const requests =
  (client: HttpClient.HttpClient, store: Store["Service"]) =>
  (...urls: string[]) =>
    Effect.forEach(urls, (url) => Effect.result(fetchText(url)), {
      concurrency: "unbounded",
    }).pipe(
      Effect.provideService(
        HttpClient.HttpClient,
        workdayRequests(client, client, store)
      ),
      Effect.forkChild
    );

it.effect(
  "reserves half of Workday’s 24 requests for its largest cluster",
  () =>
    Effect.gen(function* balanced() {
      const site = web(() => new Response("ok"));
      const delayed = HttpClient.transform(site.client, (answer) =>
        Effect.delay(answer, "1 second")
      );
      const reads = yield* requests(
        delayed,
        yield* Store
      )(
        ...["wd1", "wd12", "wd5"].flatMap((region) =>
          Array.from(
            { length: 16 },
            (_, i) => `https://tenant${i}.${region}.myworkdayjobs.com/jobs`
          )
        )
      );
      yield* TestClock.adjust("1 second");
      expect(site.asked).toHaveLength(24);
      expect(
        site.asked.filter(({ url }) => url.includes(".wd5."))
      ).toHaveLength(12);
      yield* TestClock.adjust("2 seconds");
      expect(yield* Fiber.join(reads)).toHaveLength(48);
    }).pipe(Effect.provide(memory().layer))
);

it.effect(
  "starts healthy Workday requests together across hosts and clusters",
  () =>
    Effect.gen(function* paced() {
      const site = web(() => new Response("ok"));
      const reads = yield* requests(site.client, yield* Store)(
        board,
        board,
        other
      );
      yield* TestClock.adjust(1);
      expect(site.asked.map((x) => x.url)).toStrictEqual([board, board, other]);
      expect(yield* Fiber.join(reads)).toHaveLength(3);
    }).pipe(Effect.provide(memory().layer))
);

it.effect(
  "a refusal from both profiles preserves Retry-After through a shorter refusal and restart",
  () =>
    Effect.gen(function* refused() {
      const role = `${board}/role`;
      const site = web(({ url }) =>
        url === board
          ? new Response(null, {
              status: 429,
              headers: { "retry-after": "7200" },
            })
          : refuse(403)
      );
      const fallback = web(() => refuse(429));
      const delayed = HttpClient.transform(site.client, (answer, request) =>
        Effect.delay(answer, request.url === role ? "2 seconds" : "1 second")
      );
      const read = requests(
        withFallback(delayed, fallback.client),
        yield* Store
      );
      const first = yield* read(board, role);
      yield* TestClock.adjust("61 minutes");
      yield* Fiber.join(first);
      expect(fallback.asked.map(({ url }) => url)).toEqual([board, role]);
      const restarted = yield* read(board);
      yield* TestClock.adjust("1 minute");
      yield* Fiber.join(restarted);
      expect(site.asked).toHaveLength(2);
      yield* TestClock.adjust("1 hour");
      const retry = yield* read(board);
      yield* TestClock.adjust("1 minute");
      yield* Fiber.join(retry);
      expect(site.asked).toHaveLength(3);
    }).pipe(Effect.provide(memory().layer))
);

it.effect("two throttled employers leave a third employer eligible", () =>
  Effect.gen(function* cluster() {
    const site = web(() => new Response(null, { status: 429 }));
    const read = requests(site.client, yield* Store);
    const second = board.replace("acme", "second");
    const third = board.replace("acme", "third");
    const first = yield* read(board, other);
    yield* TestClock.adjust(1);
    yield* Fiber.join(first);
    const next = yield* read(second);
    yield* TestClock.adjust(1);
    yield* Fiber.join(next);
    expect(site.asked.map((x) => x.url)).toStrictEqual([board, other, second]);
    const restarted = yield* read(third, board);
    yield* TestClock.adjust(1);
    yield* Fiber.join(restarted);
    expect(site.asked.map(({ url }) => url)).toEqual([
      board,
      other,
      second,
      third,
    ]);
  }).pipe(Effect.provide(memory().layer))
);

it.effect(
  "a cluster outage stops queued sends without blocking other clusters",
  () =>
    Effect.gen(function* unavailable() {
      const site = web(
        ({ url }) => new Response(null, { status: url === other ? 200 : 503 })
      );
      const slow = HttpClient.transform(site.client, (answer) =>
        Effect.delay(answer, "1 second")
      );
      const urls = Array.from({ length: 16 }, (_, i) =>
        board.replace("acme", `tenant${i}`)
      );
      const reads = yield* requests(slow, yield* Store)(...urls, other);
      yield* TestClock.adjust("3 seconds");
      const results = yield* Fiber.join(reads);
      expect(results.at(-1)?._tag).toBe("Success");
      expect(site.asked.filter(({ url }) => url !== other)).toHaveLength(12);
    }).pipe(Effect.provide(memory().layer))
);

it.effect(
  "defers Workday requests during weekly maintenance in Pacific time",
  () =>
    Effect.gen(function* maintenance() {
      const site = web(() => new Response("ok"));
      const client = workdayRequests(site.client, site.client, yield* Store);
      for (const iso of ["2026-07-18T06:00:00Z", "2026-12-19T07:00:00Z"]) {
        yield* TestClock.setTime(
          DateTime.toEpochMillis(DateTime.makeUnsafe(iso))
        );
        const read = fetchText(board).pipe(
          Effect.provideService(HttpClient.HttpClient, client)
        );
        const during = yield* read.pipe(Effect.result, Effect.forkChild);
        yield* TestClock.adjust("4 hours");
        expect((yield* Fiber.join(during))._tag).toBe("Failure");
        const after = yield* Effect.forkChild(read);
        yield* TestClock.adjust("1 second");
        expect(yield* Fiber.join(after)).toBe("ok");
      }
      expect(site.asked).toHaveLength(2);
    }).pipe(Effect.provide(memory().layer))
);

it.effect("a recovered host spaces probes after a successful listing", () =>
  Effect.gen(function* recovery() {
    const site = web(({ url }) =>
      url === board ? new Response("ok") : new Response(null, { status: 429 })
    );
    const run = requests(site.client, yield* Store);
    const role = `${board}/role`;
    const first = yield* run(role);
    yield* TestClock.adjust("31 seconds");
    yield* Fiber.join(first);
    const probe = yield* run(board, role);
    yield* TestClock.adjust("999 millis");
    expect(site.asked).toHaveLength(2);
    yield* TestClock.adjust("1 millis");
    yield* Fiber.join(probe);
    yield* TestClock.adjust("31 seconds");
    const later = yield* run(role);
    yield* TestClock.adjust("1 second");
    yield* Fiber.join(later);
    expect(site.asked).toHaveLength(3);
  }).pipe(Effect.provide(memory().layer))
);

it.effect("restores normal paging after four successful probes per pause", () =>
  Effect.gen(function* recovery() {
    const site = web(({ url }) =>
      url === board ? new Response("ok") : refuse(429)
    );
    const run = requests(site.client, yield* Store);
    for (const seconds of [30, 60]) {
      const refused = yield* run(`${board}/refused`);
      yield* TestClock.adjust(seconds * 1000);
      yield* Fiber.join(refused);
      const before = site.asked.length;
      const pages = yield* run(...Array.from({ length: 9 }, () => board));
      yield* TestClock.adjust("2999 millis");
      expect(site.asked.length - before).toBe(3);
      yield* TestClock.adjust("1 second");
      expect(site.asked.length - before).toBe(9);
      yield* Fiber.join(pages);
    }
  }).pipe(Effect.provide(memory().layer))
);

it.effect(
  "one burst of refusals pauses its host once and leaves another employer running",
  () =>
    Effect.gen(function* burst() {
      const site = web(({ url }) =>
        url === board ? new Response(null, { status: 429 }) : new Response("ok")
      );
      const client = HttpClient.transform(site.client, (answer) =>
        Effect.delay(answer, "1 second")
      );
      const workday = workdayRequests(client, client, yield* Store);
      const read = (url: string) =>
        Effect.result(
          fetchText(url).pipe(
            Effect.provideService(HttpClient.HttpClient, workday)
          )
        );
      const first = yield* Effect.forEach(
        Array.from({ length: 4 }, () => board),
        read,
        { concurrency: "unbounded" }
      ).pipe(Effect.forkChild);
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(first);
      expect(site.asked).toHaveLength(4);
      const healthy = yield* read(board.replace("acme", "second")).pipe(
        Effect.forkChild
      );
      yield* TestClock.adjust("1 second");
      expect((yield* Fiber.join(healthy))._tag).toBe("Success");
      yield* TestClock.adjust("30 seconds");
      const retry = yield* read(board).pipe(Effect.forkChild);
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(retry);
      expect(site.asked).toHaveLength(6);
    }).pipe(Effect.provide(memory().layer))
);

it.effect.prop(
  "retries transient server errors twice without retrying refusals or outages",
  {
    errors: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 4 })),
    status: Schema.Literals([500, 502, 504, 403, 404, 429, 503]),
  },
  ({ errors, status }) =>
    Effect.gen(function* retries() {
      let asked = 0;
      const site = web(() => {
        asked += 1;
        return new Response("ok", { status: asked <= errors ? status : 200 });
      });
      const reads = yield* requests(site.client, yield* Store)(board);
      yield* TestClock.adjust("2 seconds");
      const attempts = [500, 502, 504].includes(status)
        ? Math.min(errors + 1, 3)
        : 1;
      expect(asked).toBe(attempts);
      expect((yield* Fiber.join(reads))[0]?._tag).toBe(
        attempts > errors ? "Success" : "Failure"
      );
    }).pipe(Effect.provide(memory().layer))
);
