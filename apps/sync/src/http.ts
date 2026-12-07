import { Effect, Layer, Schedule, Schema } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  Cookies,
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

/** Like {@link fetchText}, plus where redirects ended and the cookies set. */
export const fetchPage = (url: string) =>
  send(url, {}, (response) =>
    Effect.map(response.text, (html) => ({
      cookie: Cookies.toCookieHeader(response.cookies),
      html,
      url: response.url || url,
    }))
  );

const broken = (url: string, cause: unknown) =>
  new SourceError({ cause, status: null, url });

/** Decodes JSON text, so connectors only see fields they declared. */
export const parseJson =
  <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  (text: string) =>
    Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.mapError((cause) => broken(url, cause))
    );

export const fetchJson = <A>(
  url: string,
  schema: Schema.Codec<A, unknown>,
  options: RequestOptions = {}
) =>
  fetchText(url, {
    ...options,
    headers: { accept: "application/json", ...options.headers },
  }).pipe(Effect.flatMap(parseJson(url, schema)));

/** The first capture of `pattern`, or a failure naming the page that changed. */
export const capture = (url: string, text: string, pattern: RegExp) => {
  const found = pattern.exec(text)?.[1];
  return found === undefined
    ? Effect.fail(broken(url, `Nothing matched ${pattern}`))
    : Effect.succeed(found);
};

/** Fetches page 0, reads the page count off it, then fetches the rest. */
export const paged = <A, E, R>(
  fetch: (page: number) => Effect.Effect<A, E, R>,
  pages: (first: A) => number
) =>
  Effect.gen(function* fetchAll() {
    const first = yield* fetch(0);
    const rest = yield* Effect.forEach(
      Array.from({ length: Math.max(0, pages(first) - 1) }, (_, at) => at + 1),
      fetch,
      { concurrency: 4 }
    );
    return [first, ...rest];
  });

/** Third-party payloads omit or null fields freely. */
export const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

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
        times: 5,
      })
    )
  )
).pipe(Layer.provide(FetchHttpClient.layer));
