import { Effect, Schema, Scope } from "effect";
import type { HttpClientRequest } from "effect/http";
import {
  Headers,
  HttpClient,
  HttpClientError,
  HttpClientResponse,
} from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { FORBIDDEN, TOO_MANY_REQUESTS } from "./http.ts";

const Reply = Schema.Struct({
  status: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 599 })),
  retry: Schema.String,
  body: Schema.String,
});

const decoder = new TextDecoder();
const content = ({ body }: HttpClientRequest.HttpClientRequest) =>
  body._tag === "Uint8Array" ? decoder.decode(body.body) : undefined;

const transport = <E>(
  send: (
    request: HttpClientRequest.HttpClientRequest,
    url: URL
  ) => Effect.Effect<typeof Reply.Type, E>
) =>
  HttpClient.make((request, url) =>
    Effect.gen(function* exchange() {
      const reply = yield* send(request, url);
      const { body, status, retry } = yield* Schema.decodeEffect(Reply)(reply);
      return HttpClientResponse.fromWeb(
        request,
        new Response(body || null, {
          status,
          headers: { "retry-after": retry },
        })
      );
    }).pipe(
      Effect.mapError(
        (cause) =>
          new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({ cause, request }),
          })
      )
    )
  );

export const curl = Effect.map(
  ChildProcessSpawner.ChildProcessSpawner,
  (processes) =>
    transport((request, url) => {
      const body = content(request);
      const command = ChildProcess.make("curl", [
        "--disable",
        "--globoff",
        "--silent",
        "--max-time",
        "20",
        "--write-out",
        "\n%{exitcode} %{response_code} %header{retry-after}",
        ...(body === undefined
          ? []
          : ["--header", "Content-Type: application/json", "--data-raw", body]),
        "--url",
        url.href,
      ]);
      return Effect.map(processes.string(command), (output) => {
        const at = output.lastIndexOf("\n");
        const [, code, retry = ""] =
          /^0 (\d{3}) (.*)$/u.exec(output.slice(at + 1)) ?? [];
        return { status: Number(code), retry, body: output.slice(0, at) };
      });
    })
);

const browser = Effect.fnUntraced(function* browser(
  impersonate: "chrome" | "safari"
) {
  const scope = yield* Effect.scope;
  const session = yield* Effect.cached(
    Effect.gen(function* openSession() {
      const { Session } = yield* Effect.tryPromise(() => import("impers"));
      return yield* Effect.acquireRelease(
        Effect.sync(
          () => new Session({ impersonate, timeout: 20, maxConnections: 24 })
        ),
        (client) => Effect.promise(() => client.close())
      );
    }).pipe(Effect.provideService(Scope.Scope, scope))
  );
  return transport(
    Effect.fnUntraced(function* browserRequest(request, url) {
      const client = yield* session;
      const body = content(request);
      const reply = yield* Effect.tryPromise((signal) =>
        client.request(request.method, url.href, {
          signal,
          headers: {
            ...Headers.remove(request.headers, "user-agent"),
            ...(body !== undefined && { "content-type": "application/json" }),
          },
          ...(body !== undefined && { content: body }),
        })
      );
      return {
        status: reply.status,
        retry: reply.headers.get("retry-after") ?? "",
        body: reply.text,
      };
    })
  );
});

export const withFallback = (
  ordinary: HttpClient.HttpClient,
  fallback: HttpClient.HttpClient
) => {
  const preferred = new Map<string, boolean>();
  return HttpClient.make(
    Effect.fnUntraced(function* choose(request, url) {
      const switched = preferred.get(url.host) ?? false;
      const first = switched ? fallback : ordinary;
      const second = switched ? ordinary : fallback;
      const answer = yield* first.execute(request);
      if (answer.status !== FORBIDDEN && answer.status !== TOO_MANY_REQUESTS) {
        return answer;
      }
      const reply = yield* second
        .execute(request)
        .pipe(Effect.orElseSucceed(() => answer));
      if (reply.status >= 200 && reply.status < 300) {
        preferred.set(url.host, !switched);
        return reply;
      }
      return answer;
    })
  );
};

export const browserTransport = Effect.gen(function* browserClient() {
  const native = withFallback(
    yield* browser("chrome"),
    yield* browser("safari")
  );
  const portable = yield* curl;
  return HttpClient.transform(native, (answer, request) =>
    answer.pipe(Effect.catch(() => portable.execute(request)))
  );
});
