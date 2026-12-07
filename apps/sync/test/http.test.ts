import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  capture,
  fetchJson,
  fetchPage,
  fetchText,
  isMissing,
  paged,
} from "../src/http.ts";
import { refuse, serving, web } from "./support.ts";

const URL = "https://source.example/pets";
const Pet = Schema.Struct({ name: Schema.String });

describe("fetchJson", () => {
  it.effect("decodes what the source answers", () =>
    Effect.gen(function* decoded() {
      const site = serving({ [URL]: { name: "Rex" } });
      const pet = yield* fetchJson(URL, Pet).pipe(Effect.provide(site.layer));
      expect(pet).toStrictEqual({ name: "Rex" });
      expect(site.asked[0]).toMatchObject({
        headers: { accept: "application/json" },
        method: "GET",
      });
    })
  );

  it.effect("fails with the status the source refused with", () =>
    Effect.gen(function* refused() {
      const failures = yield* Effect.forEach([404, 410, 503], (status) =>
        Effect.flip(fetchJson(URL, Pet)).pipe(
          Effect.provide(web(() => refuse(status)).layer)
        )
      );
      expect(failures.map(({ status, url }) => [status, url])).toStrictEqual([
        [404, URL],
        [410, URL],
        [503, URL],
      ]);
      expect(failures.map(isMissing)).toStrictEqual([true, true, false]);
    })
  );

  it.effect("fails on an answer that is not the JSON it expected", () =>
    Effect.gen(function* malformed() {
      const failures = yield* Effect.forEach(
        [new Response("<html>"), Response.json({ name: 1 })],
        (answer) =>
          Effect.flip(fetchJson(URL, Pet)).pipe(
            Effect.provide(web(() => answer).layer)
          )
      );
      expect(failures.map(({ status }) => status)).toStrictEqual([null, null]);
      expect(failures.map(isMissing)).toStrictEqual([false, false]);
    })
  );
});

describe("fetchText", () => {
  it.effect("posts a body as JSON and a form as URL parameters", () =>
    Effect.gen(function* posted() {
      const site = web(() => new Response("ok"));
      yield* Effect.all([
        fetchText(URL, { body: { page: 1 } }),
        fetchText(URL, { form: { kind: "dog", q: "a b" } }),
      ]).pipe(Effect.provide(site.layer));
      expect(
        site.asked.map(({ body, method }) => [method, body])
      ).toStrictEqual([
        ["POST", '{"page":1}'],
        ["POST", "kind=dog&q=a+b"],
      ]);
    })
  );
});

describe("fetchPage", () => {
  it.effect("keeps the cookies a page set, ready to send back", () =>
    Effect.gen(function* cookies() {
      const site = web(
        () =>
          new Response("<p>hi</p>", {
            headers: { "set-cookie": "session=abc; Path=/; HttpOnly" },
          })
      );
      const page = yield* fetchPage(URL).pipe(Effect.provide(site.layer));
      expect(page).toStrictEqual({
        cookie: "session=abc",
        html: "<p>hi</p>",
        url: URL,
      });
    })
  );
});

describe("capture", () => {
  it.effect("returns the first group, or fails naming the source", () =>
    Effect.gen(function* captured() {
      expect(yield* capture(URL, 'token="t1"', /token="(\w+)"/u)).toBe("t1");
      const failure = yield* Effect.flip(capture(URL, "", /token="(\w+)"/u));
      expect(failure).toMatchObject({ status: null, url: URL });
    })
  );
});

describe("paged", () => {
  it.effect.prop(
    "fetches the first page, then exactly the pages it says there are",
    { pages: Schema.Int.check(Schema.isBetween({ maximum: 9, minimum: 0 })) },
    Effect.fnUntraced(function* everyPage({ pages }) {
      const fetched = yield* paged(
        (page) => Effect.succeed(page),
        () => pages
      );
      expect(fetched).toStrictEqual(
        Array.from({ length: Math.max(1, pages) }, (_, page) => page)
      );
    })
  );
});
