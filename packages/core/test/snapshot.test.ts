import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { gunzip, gzip } from "../src/snapshot.ts";
import { between, upTo } from "./support.ts";

describe("gzip", () => {
  it.effect.prop(
    "unzips to the bytes it was given",
    { bytes: upTo(300, between(0, 255)) },
    Effect.fnUntraced(function* roundTrip({ bytes }) {
      const zipped = yield* gzip(Uint8Array.from(bytes));
      expect([
        ...new Uint8Array(yield* gunzip(Uint8Array.from(zipped).buffer)),
      ]).toStrictEqual(bytes);
    })
  );

  it.effect("fails on bytes that were never zipped", () =>
    Effect.gen(function* notZipped() {
      const failure = yield* Effect.flip(gunzip(Uint8Array.of(1, 2, 3).buffer));
      expect(failure).toBeInstanceOf(Error);
    })
  );
});
