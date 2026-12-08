import { Cause, Effect, Layer, Schedule } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
} from "effect/http";

import { ANSWERS_WITHIN } from "./http.ts";

const RETRIES = 5;
const REVALIDATION_ANSWERS_WITHIN = "2 seconds";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const isRevalidation = ({ headers }: HttpClientRequest.HttpClientRequest) =>
  "if-none-match" in headers;

export const hedgingRevalidations = (client: HttpClient.HttpClient) =>
  HttpClient.transform(client, (response, request) =>
    isRevalidation(request)
      ? Effect.raceFirst(
          response,
          Effect.delay(client.execute(request), REVALIDATION_ANSWERS_WITHIN)
        )
      : response
  );

const timedOut = (error: unknown) =>
  HttpClientError.isHttpClientError(error) &&
  error.reason._tag === "TransportError" &&
  Cause.isTimeoutError(error.reason.cause);

export const answering = (client: HttpClient.HttpClient) =>
  client.pipe(
    HttpClient.timeout(ANSWERS_WITHIN),
    HttpClient.mapRequest(
      HttpClientRequest.setHeader("user-agent", USER_AGENT)
    ),
    hedgingRevalidations,
    HttpClient.filterStatusOk,
    HttpClient.retryTransient({
      schedule: Schedule.exponential("500 millis").pipe(
        Schedule.while(({ input }) => !timedOut(input))
      ),
      times: RETRIES,
    })
  );

export const HttpLive = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(HttpClient.HttpClient, answering)
).pipe(Layer.provide(FetchHttpClient.layer));
