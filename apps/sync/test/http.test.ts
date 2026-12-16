import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Layer, Schema } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";

import {
  capture,
  fetchJson,
  fetchJsonCached,
  fetchPage,
  fetchStaying,
  fetchText,
  fetchUnforwarded,
  isMissing,
  maybe,
  paged,
} from "../src/http.ts";
import { memory, refuse, serving, web } from "./support.ts";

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

const Revision = Schema.Struct({
  answers: Schema.Literals([200, 200, 404, 429, 503]),
  pet: Schema.Literals(["rex", "tom"]),
  version: Schema.Literals(["v1", "v2", "v3"]),
});

describe("fetchJsonCached", () => {
  it.effect.prop(
    "downloads an answer only when its ETag has changed, and keeps the last one while the source is busy or down",
    { revisions: Schema.Array(Revision) },
    Effect.fnUntraced(function* runs({ revisions }) {
      const store = memory();
      const current = new Map<string, { answers: number; version: string }>();
      let downloads = 0;
      const site = web(({ headers, url }) => {
        const { answers = 404, version } = current.get(url) ?? {};
        const etag = `"${version}"`;
        const cacheControlAsFetchSendsIt =
          headers["cache-control"] ?? "no-cache";
        if (answers !== 200) {
          return refuse(answers);
        }
        if (
          headers["if-none-match"] === etag &&
          cacheControlAsFetchSendsIt !== "no-cache"
        ) {
          return refuse(304);
        }
        downloads += 1;
        return Response.json({ name: version }, { headers: { etag } });
      });

      const kept = new Map<string, string>();
      for (const { answers, pet, version } of revisions) {
        const url = `${URL}/${pet}`;
        current.set(url, { answers, version });
        const before = downloads;
        const last = kept.get(pet);
        const unavailable = answers === 429 || answers === 503;

        const found = yield* Effect.match(fetchJsonCached(url, Pet), {
          onFailure: ({ status }) => status,
          onSuccess: ({ name }) => name,
        }).pipe(Effect.provide([site.layer, store.layer]));

        if (answers === 200) {
          expect(found).toBe(version);
          expect(downloads - before).toBe(last === version ? 0 : 1);
          kept.set(pet, version);
        } else {
          expect(found).toBe(unavailable && last ? last : answers);
        }
      }
    })
  );

  it.effect(
    "downloads an answer again, in its place, when it is read for optional fields it was not kept with",
    Effect.fnUntraced(function* runs() {
      const store = memory();
      const site = web(({ headers }) =>
        headers["if-none-match"]
          ? refuse(304)
          : Response.json(
              { age: 3, name: "Rex" },
              { headers: { etag: '"v1"' } }
            )
      );
      const Aged = Schema.Struct({
        age: Schema.optionalKey(Schema.Number),
        name: Schema.String,
      });
      const read = <A>(schema: Schema.Codec<A, unknown>) =>
        fetchJsonCached(URL, schema).pipe(
          Effect.provide([site.layer, store.layer])
        );
      yield* read(Pet);
      expect(yield* read(Pet)).toStrictEqual({ name: "Rex" });
      expect(yield* read(Aged)).toStrictEqual({ age: 3, name: "Rex" });
      expect(new Set(store.written).size).toBe(1);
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

const landing = (url: string) =>
  web(() => Object.defineProperty(new Response("<p>"), "url", { value: url }))
    .layer;

describe("fetchStaying", () => {
  it.effect("takes a page that forwards somewhere else as missing", () =>
    Effect.gen(function* forwarded() {
      const home = "https://jobs.example/acme/";

      const stayed = yield* fetchStaying(`${home}list`, home).pipe(
        Effect.provide(landing(`${home}list`))
      );
      expect(stayed).toBe("<p>");

      const gone = yield* Effect.flip(
        fetchStaying(`${home}list`, home).pipe(
          Effect.provide(landing("https://jobs.example/"))
        )
      );
      expect(isMissing(gone)).toBe(true);
    })
  );
});

const signInLoop: typeof globalThis.fetch = (_, init) =>
  init?.redirect === "manual"
    ? Promise.resolve(
        new Response(null, { headers: { location: "/login" }, status: 302 })
      )
    : Promise.reject(new TypeError("redirect count exceeded"));

describe("fetchUnforwarded", () => {
  it.effect("takes a page that forwards as missing without following it", () =>
    Effect.gen(function* forwarded() {
      const gone = yield* Effect.flip(fetchUnforwarded(URL)).pipe(
        Effect.provide(
          Layer.effect(
            HttpClient.HttpClient,
            Effect.map(HttpClient.HttpClient, HttpClient.filterStatusOk)
          ).pipe(Layer.provide(FetchHttpClient.layer))
        ),
        Effect.provideService(FetchHttpClient.Fetch, signInLoop)
      );
      expect(isMissing(gone)).toBe(true);
    })
  );
});

describe("maybe", () => {
  const Field = Schema.optionalKey(
    Schema.NullOr(Schema.Literals(["", "Acme"]))
  );
  const Row = Schema.Struct({
    name: maybe(Schema.String),
    url: maybe(Schema.String),
  });

  it.effect.prop(
    "reads a null field as one the source left out",
    { given: Schema.Struct({ name: Field, url: Field }) },
    Effect.fnUntraced(function* decodes({ given }) {
      expect(yield* Schema.decodeEffect(Row)(given)).toStrictEqual(
        Object.fromEntries(
          Object.entries(given).filter(([, value]) => value !== null)
        )
      );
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
    "fetches the first page, then as many as hold the rows it counts",
    { rows: between(0, 40), size: between(1, 12) },
    Effect.fnUntraced(function* everyPage({ rows, size }) {
      const fetched = yield* paged(
        (page) => Effect.succeed(page),
        () => rows / size
      );
      const pages = [0];
      for (let seen = size; seen < rows; seen += size) {
        pages.push(pages.length);
      }
      expect(fetched).toStrictEqual(pages);
    })
  );
});
