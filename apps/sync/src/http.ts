import { Effect, Layer, Schedule, Schema } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
} from "effect/http";
import type { HttpClientResponse } from "effect/http";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export class SourceError extends Schema.TaggedError<SourceError>()(
  "SourceError",
  {
    cause: Schema.Defect(),
    status: Schema.NullOr(Schema.Int),
    url: Schema.String,
  }
) {}

export const isMissing = (error: SourceError) =>
  error.status === 404 || error.status === 410;

interface RequestOptions {
  readonly body?: unknown;
  readonly form?: Readonly<Record<string, string>>;
  readonly headers?: Readonly<Record<string, string>>;
}

const build = (url: string, { body, form, headers = {} }: RequestOptions) => {
  if (form) {
    return HttpClientRequest.post(url, { headers }).pipe(
      HttpClientRequest.bodyUrlParams(form)
    );
  }
  return body === undefined
    ? HttpClientRequest.get(url, { headers })
    : HttpClientRequest.post(url, { headers }).pipe(
        HttpClientRequest.bodyJsonUnsafe(body)
      );
};

const send = <A, E>(
  url: string,
  options: RequestOptions,
  read: (response: HttpClientResponse.HttpClientResponse) => Effect.Effect<A, E>
) =>
  HttpClient.execute(build(url, options)).pipe(
    Effect.flatMap(read),
    Effect.timeout("60 seconds"),
    Effect.mapError(
      (cause) =>
        new SourceError({
          cause,
          status: HttpClientError.isHttpClientError(cause)
            ? (cause.response?.status ?? null)
            : null,
          url,
        })
    )
  );

/** Fetches a page. A `body` makes it a JSON POST, a `form` a form POST. */
export const fetchText = (url: string, options: RequestOptions = {}) =>
  send(url, options, (response) => response.text);

/** Like {@link fetchText}, but also reports where redirects ended up. */
export const fetchPage = (url: string) =>
  send(url, {}, (response) =>
    Effect.map(response.text, (html) => ({ html, url: response.url || url }))
  );

/** Fetches JSON and decodes it, so connectors only see fields they declared. */
export const fetchJson = <A>(
  url: string,
  schema: Schema.Codec<A, unknown>,
  options: RequestOptions = {}
) =>
  send(
    url,
    { ...options, headers: { accept: "application/json", ...options.headers } },
    (response) =>
      Effect.flatMap(response.json, Schema.decodeUnknownEffect(schema))
  );

export const HttpLive = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(HttpClient.HttpClient, (client) =>
    client.pipe(
      HttpClient.mapRequest(
        HttpClientRequest.setHeader("user-agent", USER_AGENT)
      ),
      HttpClient.filterStatusOk,
      HttpClient.retryTransient({
        schedule: Schedule.exponential("500 millis"),
        times: 3,
      })
    )
  )
).pipe(Layer.provide(FetchHttpClient.layer));
