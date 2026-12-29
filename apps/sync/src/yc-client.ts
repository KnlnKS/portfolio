import { Clock, DateTime, Effect, Option, Schema, Semaphore } from "effect";
import { HttpClient } from "effect/http";

import type { Store } from "./store.ts";

const FILE = "yc-throttle.json";
const MINUTE = 60_000;
const MAX_DELAY = 30_000;
const RECOVER_AFTER = 100;
const State = Schema.Struct({
  until: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
  delay: Schema.Finite.check(
    Schema.isBetween({ minimum: 0, maximum: MAX_DELAY })
  ),
  pause: Schema.Finite.check(
    Schema.isBetween({ minimum: MINUTE, maximum: 15 * MINUTE })
  ),
});
const resumeAt = (now: number, retry: string) =>
  /^\d+$/u.test(retry)
    ? now + Number(retry) * 1000
    : Option.getOrElse(
        Option.map(DateTime.make(retry), DateTime.toEpochMillis),
        () => 0
      );

export const ycRequests = Effect.fn("ycRequests")(function* ycRequests(
  store: Store["Service"]
) {
  let state = (yield* store.read(FILE, State)) ?? {
    until: 0,
    delay: 0,
    pause: MINUTE,
  };
  let next = 0;
  let healthy = 0;
  const slots = yield* Semaphore.make(4);
  const starts = yield* Semaphore.make(1);
  const updates = yield* Semaphore.make(1);
  const turn = starts.withPermits(1)(
    Effect.gen(function* turn() {
      while (true) {
        const now = yield* Clock.currentTimeMillis;
        const wait = Math.max(state.until, next) - now;
        if (wait <= 0) {
          next = now + state.delay;
          return;
        }
        yield* Effect.sleep(wait);
      }
    })
  );
  return (client: HttpClient.HttpClient) =>
    HttpClient.transform(client, (response, request) => {
      if (URL.parse(request.url)?.host !== "www.ycombinator.com") {
        return response;
      }
      return slots.withPermits(1)(
        Effect.gen(function* send() {
          yield* turn;
          const started = yield* Clock.currentTimeMillis;
          const answer = yield* response;
          yield* updates.withPermits(1)(
            Effect.gen(function* update() {
              const now = yield* Clock.currentTimeMillis;
              if (answer.status === 429 || answer.status === 503) {
                const retry = resumeAt(
                  now,
                  answer.headers["retry-after"] ?? ""
                );
                if (started >= state.until) {
                  state = {
                    until: Math.max(now + state.pause, retry),
                    delay: Math.min(MAX_DELAY, Math.max(1000, state.delay * 2)),
                    pause: Math.min(15 * MINUTE, state.pause * 2),
                  };
                  healthy = 0;
                } else {
                  state = { ...state, until: Math.max(state.until, retry) };
                }
                yield* store.write(FILE, state);
                yield* Effect.logWarning(
                  `YC answered ${answer.status}; pausing until ${state.until}, spacing requests ${state.delay} ms apart`
                );
              } else if (
                answer.status < 400 &&
                started >= state.until &&
                state.delay > 0
              ) {
                healthy += 1;
                if (healthy >= RECOVER_AFTER) {
                  const delay = Math.floor(state.delay * 0.75);
                  state = {
                    until: 0,
                    delay: delay < 100 ? 0 : delay,
                    pause: MINUTE,
                  };
                  healthy = 0;
                } else if (state.pause === MINUTE) {
                  return;
                } else {
                  state = { ...state, pause: MINUTE };
                }
                yield* store.write(FILE, state);
              }
            })
          );
          return answer;
        })
      );
    });
});
