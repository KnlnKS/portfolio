import { describe, expect, it } from "@effect/vitest";
import {
  BROTLI_JOB_INDEX,
  ENCODED_JOBS,
  JOB_INDEX,
} from "@portfolio/core/snapshot";
import { Effect } from "effect";

import { dataUrl } from "../src/data.ts";
import { serveJobIndex } from "../src/job-index.ts";

const url = new URL(dataUrl(ENCODED_JOBS), "https://site.test");

describe("serveJobIndex", () => {
  it.effect.each([
    ["br", '"br-v2"', 304],
    ["br", '"br-v1"', 200],
    ["gzip", '"br-v2"', 200],
    ["gzip", '"gzip-v2"', 304],
  ] as const)(
    "revalidates the selected %s representation against %s",
    ([encoding, validator, status]) =>
      Effect.gen(function* revalidate() {
        const request = new Request(url, {
          headers: { "Accept-Encoding": encoding, "If-None-Match": validator },
        });
        const response = yield* Effect.promise(() =>
          Promise.resolve(
            serveJobIndex(request, {
              fetch: (asset, init) => {
                const etag = asset.pathname.endsWith(BROTLI_JOB_INDEX)
                  ? '"br-v2"'
                  : '"gzip-v2"';
                const fresh =
                  new Headers(init.headers).get("If-None-Match") === etag;
                return Promise.resolve(
                  new Response(fresh ? null : "index", {
                    headers: { etag },
                    status: fresh ? 304 : 200,
                  })
                );
              },
            })
          )
        );
        expect(response?.status).toBe(status);
        expect(response?.body === null).toBe(status === 304);
        expect(response?.headers.get("ETag")).toBe(`"${encoding}-v2"`);
        expect(response?.headers.get("Vary")).toBe("Accept-Encoding");
        expect(response?.headers.get("Cache-Control")).toContain("max-age=600");
      })
  );

  it.effect.each([
    ["gzip, deflate, br, zstd", null, "br", BROTLI_JOB_INDEX],
    ["gzip, br", "gzip, br;q=0", "gzip", JOB_INDEX],
    ["br;q=0.5, gzip", null, "gzip", JOB_INDEX],
    ["gzip;q=0, *", null, "br", BROTLI_JOB_INDEX],
  ] as const)(
    "serves the encoding accepted by the visitor (%s, original %s)",
    ([accepted, clientAcceptEncoding, encoding, file]) =>
      Effect.gen(function* encoded() {
        const request = Object.assign(
          new Request(url, { headers: { "accept-encoding": accepted } }),
          { cf: { clientAcceptEncoding } }
        );
        const response = yield* Effect.promise(() =>
          Promise.resolve(
            serveJobIndex(request, {
              fetch: (asset) => Promise.resolve(new Response(asset.href)),
            })
          )
        );
        expect(response?.headers.get("Content-Encoding")).toBe(encoding);
        expect(response?.headers.get("Vary")).toBe("Accept-Encoding");
        expect(
          yield* Effect.promise(() => response?.text() ?? Promise.resolve(""))
        ).toBe(new URL(dataUrl(file), url).href);
      })
  );

  it.effect(
    "refuses to send compressed bytes if neither encoding is accepted",
    () =>
      Effect.gen(function* unsupported() {
        const response = yield* Effect.promise(() =>
          Promise.resolve(
            serveJobIndex(
              new Request(url, {
                headers: { "accept-encoding": "identity, br;q=0, gzip;q=0" },
              }),
              { fetch: () => Promise.resolve(new Response()) }
            )
          )
        );
        expect(response?.status).toBe(406);
      })
  );
});
