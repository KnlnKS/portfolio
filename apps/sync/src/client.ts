import {
  Cause,
  Clock,
  Effect,
  Layer,
  Schedule,
  Schema,
  Semaphore,
} from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
} from "effect/http";

import {
  ANSWERS_WITHIN,
  NOT_MODIFIED,
  SentAgainAfter,
  TOO_MANY_REQUESTS,
} from "./http.ts";
import { Store } from "./store.ts";
import { workdayRequests } from "./workday-client.ts";
import { workdayTransport } from "./workday-transport.ts";
import { ycRequests } from "./yc-client.ts";

const RETRIES = 5;

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export const sendingAgain = (client: HttpClient.HttpClient) =>
  HttpClient.transform(client, (response, request) =>
    Effect.flatMap(SentAgainAfter, (after) => {
      if (after === null) {
        return response;
      }
      const second = client.execute(request).pipe(
        Effect.delay(after),
        Effect.flatMap((reply) =>
          reply.status === 200 || reply.status === NOT_MODIFIED
            ? Effect.succeed(reply)
            : Effect.never
        ),
        Effect.catch(() => Effect.never)
      );
      return Effect.raceFirst(response, second);
    })
  );

const A_MINUTE = 60_000;
const MILLIS_APART: Readonly<Record<string, number>> = {
  "apply.workable.com": 50,
  "boards-api.greenhouse.io": 66,
  "careers.cisco.com": 150,
  "jobs.ashbyhq.com": 20,
  "jobs.dover.com": 350,
  "recruiting.paylocity.com": 300,
  "www.battery.com": 1650,
  "www.careers-page.com": 1000,
  "www.insightpartners.com": 1500,
};

const turnsEvery = (apart: number) => {
  const gate = Semaphore.makeUnsafe(1);
  let refusedUntil = 0;
  return {
    refused: Effect.map(Clock.currentTimeMillis, (now) => {
      refusedUntil = now + A_MINUTE;
    }),
    turn: gate.withPermits(1)(
      Effect.flatMap(Clock.currentTimeMillis, (now) =>
        Effect.sleep(Math.max(apart, refusedUntil - now))
      )
    ),
  };
};

const takingTurns = (client: HttpClient.HttpClient) => {
  const hosts = new Map(
    Object.entries(MILLIS_APART).map(([host, apart]) => [
      host,
      turnsEvery(apart),
    ])
  );
  return HttpClient.transform(client, (response, request) => {
    const host = hosts.get(URL.parse(request.url)?.host ?? "");
    return host
      ? Effect.gen(function* inTurn() {
          yield* host.turn;
          const answer = yield* response;
          if (answer.status === TOO_MANY_REQUESTS) {
            yield* host.refused;
          }
          return answer;
        })
      : response;
  });
};

const NO_ADDRESS_OR_BAD_CERTIFICATE = /^ENOTFOUND$|CERT/u;

const isCoded = Schema.is(
  Schema.Struct({ cause: Schema.Struct({ code: Schema.String }) })
);

const answersNoDifferently = (error: unknown) => {
  if (
    !HttpClientError.isHttpClientError(error) ||
    error.reason._tag !== "TransportError"
  ) {
    return false;
  }
  const { cause } = error.reason;
  return (
    Cause.isTimeoutError(cause) ||
    (isCoded(cause) && NO_ADDRESS_OR_BAD_CERTIFICATE.test(cause.cause.code))
  );
};

export const answering = (
  client: HttpClient.HttpClient,
  control: (http: HttpClient.HttpClient) => HttpClient.HttpClient = (http) =>
    http
) =>
  client.pipe(
    HttpClient.timeout(ANSWERS_WITHIN),
    HttpClient.mapRequest(
      HttpClientRequest.setHeader("user-agent", USER_AGENT)
    ),
    sendingAgain,
    takingTurns,
    control,
    HttpClient.filterStatusOk,
    HttpClient.retryTransient({
      schedule: Schedule.exponential("500 millis").pipe(
        Schedule.while(({ input }) => !answersNoDifferently(input))
      ),
      times: RETRIES,
    })
  );

export const HttpLive = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* live() {
    return workdayRequests(
      answering(yield* HttpClient.HttpClient, yield* ycRequests(yield* Store)),
      yield* workdayTransport,
      yield* Store
    );
  })
).pipe(Layer.provide(FetchHttpClient.layer));
