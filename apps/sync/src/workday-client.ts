import {
  Clock,
  DateTime,
  Effect,
  Option,
  Schedule,
  Schema,
  Semaphore,
} from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { FORBIDDEN, TOO_MANY_REQUESTS } from "./http.ts";
import type { Store } from "./store.ts";

const HOST =
  /^https:\/\/((?:[\w-]+\.)?(wd\d+)\.myworkday(?:jobs|site)\.com)\//iu;
const UNAVAILABLE = 503;
const RECOVERY_INTERVAL = 1000;
const RECOVERY_WINDOW = 5 * 60_000;
const BASE_PAUSE = 30_000;
const HOST_CONCURRENCY = 4;
const CLUSTER_CONCURRENCY = 12;
const MAX_PAUSE = 15 * 60_000;
const PACIFIC = DateTime.zoneMakeNamedUnsafe("America/Los_Angeles");

const poolOf = (region: string) => (region === "wd5" ? "wd5" : "workday");
export const workdayReader = (board: string) =>
  poolOf(HOST.exec(`https://${board}`)?.[2]?.toLowerCase() ?? "");

export const isMaintenance = (time: number) => {
  const { weekDay, hour } = DateTime.toParts(
    DateTime.setZone(DateTime.makeUnsafe(time), PACIFIC)
  );
  return (weekDay === 5 && hour === 23) || (weekDay === 6 && hour < 3);
};

const Pause = Schema.Struct({
  delay: Schema.Int.check(Schema.isGreaterThan(0)),
  until: Schema.Int,
});
const Limits = Schema.Struct({
  until: Schema.Int,
  hosts: Schema.Record(Schema.String, Pause),
});
type Limits = typeof Limits.Type;
const READY: Limits = {
  until: 0,
  hosts: {},
};

const resumeAt = (now: number, retry: string, delay: number) => {
  const requested = /^\d+$/u.test(retry)
    ? now + Number(retry) * 1000
    : Option.getOrElse(
        Option.map(DateTime.make(retry), DateTime.toEpochMillis),
        () => 0
      );
  return Math.max(now + delay, requested);
};

const pause = (
  current: Limits,
  host: string,
  now: number,
  { status, headers }: HttpClientResponse.HttpClientResponse
): Limits => {
  const prior = current.hosts[host];
  let delay = BASE_PAUSE;
  if (prior && prior.until > now) {
    ({ delay } = prior);
  } else if (prior && prior.until + RECOVERY_WINDOW > now) {
    delay = Math.min(MAX_PAUSE, prior.delay * 2);
  }
  const resume = resumeAt(now, headers["retry-after"] ?? "", delay);
  return {
    until:
      status === UNAVAILABLE ? Math.max(current.until, resume) : current.until,
    hosts: {
      ...current.hosts,
      [host]: { delay, until: Math.max(prior?.until ?? 0, resume) },
    },
  };
};

const deadline = (limits: Limits, host: string) =>
  Math.max(limits.until, limits.hosts[host]?.until ?? 0);

const makeCluster = (file: string, store: Store["Service"]) => {
  const gate = Semaphore.makeUnsafe(1);
  let limits: Limits | undefined;
  const load = Effect.gen(function* loadLimits() {
    limits ??= (yield* store.read(file, Limits)) ?? READY;
    return limits;
  });
  const read = Effect.suspend(() =>
    limits ? Effect.succeed(limits) : gate.withPermits(1)(load)
  );
  const record = Effect.fnUntraced(
    function* recordRefusal(
      host: string,
      reply: HttpClientResponse.HttpClientResponse
    ) {
      limits = pause(yield* load, host, yield* Clock.currentTimeMillis, reply);
      yield* store.write(file, limits);
    },
    gate.withPermits(1),
    Effect.uninterruptible
  );
  return { read, record };
};

const makeHost = () => ({
  gate: Semaphore.makeUnsafe(HOST_CONCURRENCY),
  next: 0,
  until: 0,
  probes: 0,
});

export const workdayRequests = (
  client: HttpClient.HttpClient,
  workday: HttpClient.HttpClient,
  store: Store["Service"]
) => {
  const pools = {
    wd5: Semaphore.makeUnsafe(CLUSTER_CONCURRENCY),
    workday: Semaphore.makeUnsafe(CLUSTER_CONCURRENCY),
  };
  const clusters = new Map<string, ReturnType<typeof makeCluster>>();
  const hosts = new Map<string, ReturnType<typeof makeHost>>();
  return HttpClient.transform(client, (response, request) => {
    const [, tenant, region] = HOST.exec(request.url) ?? [];
    if (!tenant || !region) {
      return response;
    }
    const host = tenant.toLowerCase();
    const key = region.toLowerCase();
    const cluster =
      clusters.get(key) ?? makeCluster(`workday/${key}.json`, store);
    clusters.set(key, cluster);
    const turns = hosts.get(host) ?? makeHost();
    hosts.set(host, turns);
    const defer = (status: number) =>
      HttpClientResponse.fromWeb(request, new Response(null, { status }));
    const dispatch = Effect.gen(function* dispatch() {
      const limits = yield* cluster.read;
      const now = yield* Clock.currentTimeMillis;
      if (deadline(limits, host) > now) {
        return defer(TOO_MANY_REQUESTS);
      }
      if (isMaintenance(now)) {
        return defer(UNAVAILABLE);
      }
      turns.next = now + RECOVERY_INTERVAL;
      const answer = yield* workday.execute(request);
      if ([FORBIDDEN, TOO_MANY_REQUESTS, UNAVAILABLE].includes(answer.status)) {
        yield* cluster.record(host, answer);
      }
      return answer;
    }).pipe(
      pools[poolOf(key)].withPermits(1),
      Effect.repeat({
        while: (answer) => [500, 502, 504].includes(answer.status),
        times: 2,
        schedule: Schedule.exponential("500 millis"),
      })
    );
    return Effect.gen(function* schedule() {
      const until = deadline(yield* cluster.read, host);
      const now = yield* Clock.currentTimeMillis;
      if (until > now) {
        return defer(TOO_MANY_REQUESTS);
      }
      if (turns.until !== until) {
        turns.until = until;
        turns.probes = 0;
      }
      if (
        !until ||
        until + RECOVERY_WINDOW <= now ||
        turns.probes >= HOST_CONCURRENCY
      ) {
        return yield* turns.gate.withPermits(1)(dispatch);
      }
      return yield* turns.gate.withPermits(HOST_CONCURRENCY)(
        Effect.gen(function* recover() {
          if (turns.probes >= HOST_CONCURRENCY) {
            return yield* dispatch;
          }
          const wait = turns.next - (yield* Clock.currentTimeMillis);
          if (wait > 0) {
            yield* Effect.sleep(wait);
          }
          const answer = yield* dispatch;
          turns.probes = answer.status === 200 ? turns.probes + 1 : 0;
          return answer;
        })
      );
    }).pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));
  });
};
