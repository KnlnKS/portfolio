import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Result, Schema } from "effect";
import { TestClock } from "effect/testing";

import {
  annual,
  incremental,
  matches,
  statedPay,
  written,
} from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import { broken, missing } from "../src/http.ts";
import { memory } from "./support.ts";

const posting = (id: string): Posting => ({
  department: "",
  description: "",
  id,
  locations: [],
  pay: [],
  title: id,
  url: `https://jobs.example/${id}`,
  workplace: null,
});

const Id = Schema.Literals(["a", "b", "c", "d", "e"]);
const Row = Schema.Struct({ id: Id, title: Schema.Literals(["", "Lead"]) });
const Listing = Schema.Struct({
  board: Schema.Literals(["acme", "eu:acme"]),
  failing: Schema.Array(Id),
  gone: Schema.Array(Id),
  rows: Schema.Array(Row),
});

describe("incremental", () => {
  it.effect.prop(
    "fetches a posting once for each row its board lists it by, leaving out one whose page is gone",
    { listings: Schema.Array(Listing) },
    Effect.fnUntraced(function* runs({ listings }) {
      const store = memory();
      const listed = new Map<string, readonly (typeof Row.Type)[]>();
      const saved = new Map<string, ReadonlyMap<string, string>>();
      const failing = new Set<string>();
      const gone = new Set<string>();
      const detailed: string[] = [];
      const postings = incremental(
        "lever",
        (board) => Effect.succeed(listed.get(board) ?? []),
        (_board, { id, title }) => {
          detailed.push(id);
          if (failing.has(id)) {
            return Effect.fail(broken(id, "refused"));
          }
          return gone.has(id)
            ? Effect.fail(missing(id, "closed"))
            : Effect.succeed({ ...posting(id), title });
        }
      );

      for (const listing of listings) {
        const had = saved.get(listing.board) ?? new Map<string, string>();
        const open = new Map(listing.rows.map(({ id, title }) => [id, title]));
        listed.set(
          listing.board,
          Array.from(open, ([id, title]) => ({ id, title }))
        );
        failing.clear();
        gone.clear();
        for (const id of listing.failing) {
          failing.add(id);
        }
        for (const id of listing.gone) {
          gone.add(id);
        }
        detailed.length = 0;

        const found = yield* Effect.result(
          postings(listing.board).pipe(Effect.provide(store.layer))
        );

        const asked = [...open.keys()].filter(
          (id) => had.get(id) !== open.get(id)
        );
        expect(detailed).toStrictEqual(asked);
        const kept = new Map(had);
        for (const id of asked.filter((asking) => !failing.has(asking))) {
          if (gone.has(id)) {
            kept.delete(id);
          } else {
            kept.set(id, open.get(id) ?? "");
          }
        }
        const shown = [...open.keys()].flatMap((id) => {
          const title = kept.get(id);
          return title === undefined ? [] : [[id, title] as const];
        });
        saved.set(listing.board, new Map(shown));
        expect(
          Result.getOrUndefined(found)?.map(({ id, title }) => [id, title])
        ).toStrictEqual(
          asked.some((id) => failing.has(id)) ? undefined : shown
        );
      }
    }),
    { arbitrary: { size: 8 } }
  );

  it.effect(
    "keeps the postings it read before it was cut short",
    Effect.fnUntraced(function* cutShort() {
      const store = memory();
      const detailed: string[] = [];
      const postings = incremental(
        "lever",
        () => Effect.succeed([{ id: "a" }, { id: "b" }]),
        (_board, { id }) => {
          detailed.push(id);
          return id === "b" && detailed.length < 3
            ? Effect.never
            : Effect.succeed(posting(id));
        }
      );
      const reading = yield* Effect.forkChild(
        postings("acme").pipe(Effect.provide(store.layer))
      );
      yield* TestClock.adjust("1 second");
      yield* Fiber.interrupt(reading);
      const read = yield* postings("acme").pipe(Effect.provide(store.layer));
      expect(read.map(({ id }) => id)).toStrictEqual(["a", "b"]);
      expect(detailed).toStrictEqual(["a", "b", "b"]);
    })
  );
});

const top = (...stated: Parameters<typeof annual>) => annual(...stated)[0]?.max;

describe("annual", () => {
  it("turns pay by the hour, week or month into pay by the year, however the board spells it", () => {
    expect(annual(50, 60, "usd", "per-hour-wage")).toStrictEqual([
      { currency: "USD", kind: "hourly", max: 124_800, min: 104_000 },
    ]);
    expect(top(1000, 2000, "EUR", "WEEKLY")).toBe(104_000);
    expect(top(5000, 6000, "GBP", "1 MONTH")).toBe(72_000);
    expect(top(85, 85, "USD", "Hourly PhD Pay")).toBe(176_800);
    expect(top(90_000, 120_000, "USD", "1 YEAR")).toBe(120_000);
  });

  it("takes a rate that would come to more than any rate pays as a year's pay", () => {
    expect(annual(251_000, 310_000, "USD", "Hourly PhD Pay")).toStrictEqual([
      { currency: "USD", kind: "yearly", max: 310_000, min: 251_000 },
    ]);
    expect(top(140_000, 180_000, "USD", "per-month-salary")).toBe(180_000);
    expect(top(240, 240, "USD", "1 HOUR")).toBe(499_200);
    expect(top(241, 241, "USD", "1 HOUR")).toBe(241);
    expect(top(50_000, 50_000, "BRL", "1 MONTH")).toBe(600_000);
    expect(top(100_000, 120_000, "PKR", "per-month-salary")).toBe(1_440_000);
  });

  it("takes a figure too small for a year, with no period named, as an hour's pay", () => {
    expect(top(23, 25, "USD", "1 YEAR")).toBe(52_000);
    expect(top(99, 99, "USD")).toBe(205_920);
    expect(top(100, 100, "USD", "Pay Range")).toBe(100);
  });

  it("takes a single figure as both ends of the range", () => {
    const flat = [
      { currency: "USD", kind: "yearly", max: 90_000, min: 90_000 },
    ];
    expect(annual(null, 90_000, "USD")).toStrictEqual(flat);
    expect(annual(90_000, undefined, "USD")).toStrictEqual(flat);
  });

  it("reads pay stated in thousands or millions, by a sign or a code, with a short low end in the high end's units", () => {
    expect(
      [
        "$100K - $220K",
        "$130 - $200K",
        "$130K - $160K CAD",
        "₹1.8M - ₹3M INR",
        "€3K - €7K EUR / monthly",
        "$30 - $55 / hourly",
        "$72000 - $120K",
        "$750 - $2.5K / monthly",
        "$150,000K - $180,000K",
      ].map(statedPay)
    ).toStrictEqual([
      [{ currency: "USD", kind: "yearly", max: 220_000, min: 100_000 }],
      [{ currency: "USD", kind: "yearly", max: 200_000, min: 130_000 }],
      [{ currency: "CAD", kind: "yearly", max: 160_000, min: 130_000 }],
      [{ currency: "INR", kind: "yearly", max: 3_000_000, min: 1_800_000 }],
      [{ currency: "EUR", kind: "yearly", max: 84_000, min: 36_000 }],
      [{ currency: "USD", kind: "hourly", max: 114_400, min: 62_400 }],
      [{ currency: "USD", kind: "yearly", max: 120_000, min: 72_000 }],
      [{ currency: "USD", kind: "yearly", max: 30_000, min: 9000 }],
      [{ currency: "USD", kind: "yearly", max: 180_000, min: 150_000 }],
    ]);
  });

  it("reads cents after a comma, and no pay from separators that contradict each other", () => {
    expect(
      written({ high: "62.230,50", low: "49.770,25", sign: "€" })
    ).toStrictEqual([
      { currency: "EUR", kind: "yearly", max: 62_230.5, min: 49_770.25 },
    ]);
    expect(
      written({ high: "277,3275.50", low: "213,000", sign: "$" })
    ).toStrictEqual([]);
    expect(
      written({ high: "277,000", low: "213,3275.50", sign: "$" })
    ).toStrictEqual([]);
  });

  it("reads a board's range of a few hundred as thousands, but no rate, single figure or range from the text", () => {
    const thousands = [
      { currency: "USD", kind: "yearly", max: 350_000, min: 230_000 },
    ];
    expect(annual(230, 350, "USD", "1 YEAR")).toStrictEqual(thousands);
    expect(statedPay("$230 - $350")).toStrictEqual(thousands);
    expect(top(600, 600, "USD")).toBe(600);
    expect(top(1, 100, "USD")).toBe(100);
    expect(top(150, 180, "USD", "1 HOUR")).toBe(374_400);
    expect(written({ high: "350", low: "230", sign: "$" })[0]?.max).toBe(350);
  });

  it("takes a range from nothing as its top alone", () => {
    expect(annual(0, 90_000, "USD")).toMatchObject([
      { max: 90_000, min: 90_000 },
    ]);
  });

  it("has no salary without a currency or an amount", () => {
    expect(annual(80_000, 90_000, null)).toStrictEqual([]);
    expect(annual(0, 0, "USD")).toStrictEqual([]);
    expect(annual(null, null, "USD")).toStrictEqual([]);
  });
});

describe("matches", () => {
  it("lists each board once, in lowercase, in the order it appears", () => {
    expect(
      matches("jobs.x.co/Beta jobs.x.co/acme jobs.x.co/beta", /x\.co\/(\w+)/gu)
    ).toStrictEqual(["beta", "acme"]);
  });
});
