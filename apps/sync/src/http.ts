import { hash32 } from "@portfolio/core/ids";
import {
  Context,
  Effect,
  Option,
  Predicate,
  Schema,
  SchemaTransformation,
} from "effect";
import type { Duration } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  Cookies,
} from "effect/http";
import type { HttpClientResponse } from "effect/http";

import { Store } from "./store.ts";

export const ANSWERS_WITHIN = "60 seconds";
const REVALIDATION_ANSWERS_WITHIN = "2 seconds";
const REDIRECTION = 300;
export const NOT_MODIFIED = 304;
const BAD_REQUEST = 400;
export const FORBIDDEN = 403;
const NOT_FOUND = 404;
const GONE = 410;
export const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;

export class SourceError extends Schema.TaggedError<SourceError>()(
  "SourceError",
  {
    cause: Schema.Defect(),
    status: Schema.NullOr(Schema.Int),
    url: Schema.String,
  }
) {}

export const SentAgainAfter = Context.Reference<Duration.Input | null>(
  "SentAgainAfter",
  { defaultValue: () => null }
);

export const OnLastAnswer = Context.Reference<Effect.Effect<void>>(
  "OnLastAnswer",
  { defaultValue: () => Effect.void }
);

export const usingLast = Effect.fnUntraced(function* usingLast<A>(
  last: A,
  warning: string
) {
  yield* Effect.logWarning(warning);
  yield* yield* OnLastAnswer;
  return last;
});

export const isMissing = (error: SourceError) =>
  error.status === NOT_FOUND || error.status === GONE;

export const isUnreadable = ({ cause, status }: SourceError) =>
  status === null && (typeof cause === "string" || Schema.isSchemaError(cause));

export const sourceFailure = ({ status, cause }: SourceError) =>
  status === null && typeof cause === "string"
    ? cause
    : `answered ${status ?? "nothing"}`;

const isUnavailable = ({ status }: SourceError) =>
  status === TOO_MANY_REQUESTS || (status !== null && status >= SERVER_ERROR);

export const isRefusal = (error: SourceError) =>
  error.status !== null && !isUnavailable(error);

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
    Effect.flatMap((response) =>
      read(response).pipe(Effect.timeout(ANSWERS_WITHIN))
    ),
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

export const fetchText = (url: string, options: RequestOptions = {}) =>
  send(url, options, (response) => response.text);

export const fetchBytes = (url: string) =>
  send(url, {}, (response) => response.arrayBuffer);

export const fetchPage = (url: string, options: RequestOptions = {}) =>
  send(url, options, (response) =>
    Effect.map(response.text, (html) => ({
      cookie: Cookies.toCookieHeader(response.cookies),
      html,
      url: response.url,
    }))
  );

export const broken = (url: string, cause: unknown) =>
  new SourceError({ cause, status: null, url });

export const missing = (url: string, cause: unknown) =>
  new SourceError({ cause, status: NOT_FOUND, url });

export const fetchStaying = (
  url: string,
  within: string,
  options: RequestOptions = {}
) =>
  fetchPage(url, options).pipe(
    Effect.flatMap((page) =>
      page.url.startsWith(within)
        ? Effect.succeed(page.html)
        : Effect.fail(missing(url, `Nothing here: it forwards to ${page.url}`))
    )
  );

const isForward = ({ status }: SourceError) =>
  status !== null && status >= REDIRECTION && status < BAD_REQUEST;

export const fetchUnforwarded = (url: string) =>
  fetchText(url).pipe(
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "manual" }),
    Effect.catchIf(isForward, ({ status }) =>
      Effect.fail(missing(url, `Nothing here: it answers ${status}`))
    )
  );

export const decodeFrom =
  <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  (value: unknown) =>
    Schema.decodeUnknownEffect(schema)(value).pipe(
      Effect.mapError((cause) => broken(url, cause))
    );

export const parseJson = <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  decodeFrom(url, Schema.fromJsonString(schema));

export const fetchJson = <A>(
  url: string,
  schema: Schema.Codec<A, unknown>,
  options: RequestOptions = {}
) =>
  fetchText(url, {
    ...options,
    headers: { accept: "application/json", ...options.headers },
  }).pipe(Effect.flatMap(parseJson(url, schema)));

const shapes = new WeakMap<object, string>();

const shapeOf = (schema: Schema.Top) => {
  let shape = shapes.get(schema);
  if (shape === undefined) {
    shape = hash32(
      JSON.stringify(Schema.toJsonSchemaDocument(schema))
    ).toString(36);
    shapes.set(schema, shape);
  }
  return shape;
};

export const fetchJsonCached = Effect.fn("fetchJsonCached")(function* cached<A>(
  url: string,
  schema: Schema.Codec<A, unknown>
) {
  const store = yield* Store;
  const file = `answers/${encodeURIComponent(url)}.json`;
  const shape = shapeOf(schema);
  const kept = yield* store.read(
    file,
    Schema.Struct({
      shape: Schema.Literal(shape),
      etag: Schema.String,
      answer: schema,
    })
  );
  const fresh = Effect.gen(function* fresh() {
    const { etag, text } = yield* send(
      url,
      {
        headers: {
          accept: "application/json",
          ...(kept && {
            "cache-control": "max-age=0",
            "if-none-match": kept.etag,
          }),
        },
      },
      (response) =>
        Effect.map(response.text, (body) => ({
          etag: response.headers.etag,
          text: body,
        }))
    );
    const answer = yield* parseJson(url, schema)(text);
    if (etag) {
      yield* store.write(file, { answer, etag, shape });
    }
    return answer;
  });
  if (!kept) {
    return yield* fresh;
  }
  return yield* fresh.pipe(
    Effect.provideService(SentAgainAfter, REVALIDATION_ANSWERS_WITHIN),
    Effect.catchIf(
      ({ status }) => status === NOT_MODIFIED,
      () => Effect.succeed(kept.answer)
    ),
    Effect.catchIf(
      (error) => !isMissing(error),
      (error) =>
        usingLast(
          kept.answer,
          `${url} ${sourceFailure(error)}; using its last answer`
        )
    )
  );
});

export const capture = (url: string, text: string, pattern: RegExp) => {
  const found = pattern.exec(text)?.[1];
  return found === undefined
    ? Effect.fail(broken(url, `Nothing matched ${pattern}`))
    : Effect.succeed(found);
};

export const fetchMatch = (url: string, pattern: RegExp) =>
  Effect.flatMap(fetchText(url), (html) => capture(url, html, pattern));

export const inlined = <A>(
  url: string,
  script: RegExp,
  schema: Schema.Codec<A, unknown>
) => fetchMatch(url, script).pipe(Effect.flatMap(parseJson(url, schema)));

export const paged = Effect.fnUntraced(function* paged<Page, Item, E, R>(
  fetch: (page: number) => Effect.Effect<Page, E, R>,
  pages: (first: Page) => number,
  itemsOn: (page: Page) => readonly Item[]
) {
  const first = yield* fetch(0);
  const rest = yield* Effect.forEach(
    Array.from({ length: Math.ceil(pages(first)) - 1 }, (_, at) => at + 1),
    fetch,
    { concurrency: 4 }
  );
  return [first, ...rest].flatMap(itemsOn);
});

export const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(Schema.NullOr(schema)).pipe(
    Schema.decodeTo(
      Schema.optionalKey(Schema.toType(schema)),
      SchemaTransformation.transformOptional({
        decode: Option.filter(Predicate.isNotNull),
        encode: (value) => value,
      })
    )
  );
