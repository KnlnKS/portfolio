import { expect } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { Store } from "../src/store.ts";

export interface Asked {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly method: string;
  readonly url: string;
}

const decoder = new TextDecoder();

export const web = (answer: (asked: Asked) => Response) => {
  const asked: Asked[] = [];
  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const sent = {
        body:
          request.body._tag === "Uint8Array"
            ? decoder.decode(request.body.body)
            : "",
        headers: request.headers,
        method: request.method,
        url: url.href,
      };
      asked.push(sent);
      return HttpClientResponse.fromWeb(request, answer(sent));
    })
  );
  return {
    asked,
    client,
    layer: Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.filterStatusOk(client)
    ),
  };
};

export const slow = (answer: () => Response) => {
  const atOnce = { most: 0, now: 0 };
  return {
    atOnce,
    layer: Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request) =>
        Effect.gen(function* answered() {
          atOnce.now += 1;
          atOnce.most = Math.max(atOnce.most, atOnce.now);
          yield* Effect.sleep("1 second");
          atOnce.now -= 1;
          return HttpClientResponse.fromWeb(request, answer());
        })
      )
    ),
  };
};

export const stuck = (
  isStuck: (url: string) => boolean,
  answer: () => Response
) => ({
  layer: Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      isStuck(url.href)
        ? Effect.onInterrupt(Effect.never, () => Effect.never)
        : Effect.sync(() => HttpClientResponse.fromWeb(request, answer()))
    )
  ),
});

export const refuse = (status: number) => new Response(null, { status });

export const CONSIDER = "https://jobs.firm.vc";

export const signedIn = (answer: (url: string) => Response) =>
  web(({ url }) =>
    url === `${CONSIDER}/companies`
      ? new Response('{"csrfToken":"t0k3n"}', {
          headers: { "set-cookie": "session=abc; Path=/" },
        })
      : answer(url)
  );

export const serving = (pages: Readonly<Record<string, unknown>>) =>
  web(({ url }) => (url in pages ? Response.json(pages[url]) : refuse(404)));

export const memory = () => {
  const files = new Map<string, string>();
  const written: string[] = [];
  return {
    files,
    layer: Layer.succeed(
      Store,
      Store.of({
        read: (file, schema) =>
          Effect.suspend(() =>
            Schema.decodeEffect(Schema.fromJsonString(schema))(
              files.get(file) ?? ""
            )
          ).pipe(Effect.orElseSucceed(() => null)),
        write: (file, value) =>
          Effect.sync(() => {
            written.push(file);
            files.set(file, JSON.stringify(value));
          }),
      })
    ),
    written,
  };
};

export const readEach = (
  read: (prose: string) => string | undefined,
  answers: Readonly<Record<string, string | undefined>>
) => {
  expect(
    Object.fromEntries(
      Object.keys(answers).map((prose) => [prose, read(prose)])
    )
  ).toStrictEqual(answers);
};
