import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";

import { comeet } from "../src/ats/comeet.ts";
import { memory, web } from "./support.ts";

describe("comeet", () => {
  it.effect(
    "takes a page saying the account is deactivated as a missing board",
    Effect.fnUntraced(function* deactivated() {
      const error = yield* comeet
        .postings("acme/00.000")
        .pipe(
          Effect.flip,
          Effect.provide([
            web(
              () =>
                new Response(
                  "<p>This Spark Hire Recruit account has been deactivated.</p>"
                )
            ).layer,
            memory().layer,
          ])
        );
      expect(error.status).toBe(404);
    })
  );

  it.effect(
    "dates a position by when it first joined a board read before, and leaves those already there undated",
    Effect.fnUntraced(function* dates() {
      const store = memory();
      const listing = Effect.fnUntraced(function* listing(
        at: number,
        ...uids: readonly string[]
      ) {
        yield* TestClock.setTime(at);
        const positions = uids.map((uid) => ({ name: "Engineer", uid }));
        const page = `COMPANY_POSITIONS_DATA = ${JSON.stringify(positions)};\n`;
        const open = yield* comeet
          .postings("acme/00.000")
          .pipe(
            Effect.provide([web(() => new Response(page)).layer, store.layer])
          );
        return open.map(({ postedAt }) => postedAt);
      });
      expect(yield* listing(1000, "A")).toStrictEqual([undefined]);
      expect(yield* listing(2000, "A", "B")).toStrictEqual([undefined, 2000]);
      expect(yield* listing(3000, "B", "A", "C")).toStrictEqual([
        2000,
        undefined,
        3000,
      ]);
      expect(yield* listing(4000)).toStrictEqual([]);
      expect(yield* listing(5000, "D")).toStrictEqual([5000]);
    })
  );
});
