import { describe, expect, it } from "@effect/vitest";
import { Effect, Result, Schema } from "effect";

import {
  annual,
  incremental,
  matches,
  statedPay,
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
const Listing = Schema.Struct({
  board: Schema.Literals(["acme", "eu:acme"]),
  failing: Schema.Array(Id),
  gone: Schema.Array(Id),
  ids: Schema.Array(Id),
});

describe("incremental", () => {
  it.effect.prop(
    "fetches a posting until it has it once, for as long as its board lists it, leaving out one whose page is gone",
    { listings: Schema.Array(Listing) },
    Effect.fnUntraced(function* runs({ listings }) {
      const store = memory();
      const listed = new Map<string, readonly string[]>();
      const saved = new Map<string, ReadonlySet<string>>();
      const failing = new Set<string>();
      const gone = new Set<string>();
      const detailed: string[] = [];
      const postings = incremental(
        "lever",
        (board) =>
          Effect.succeed((listed.get(board) ?? []).map((id) => ({ id }))),
        (_board, { id }) => {
          detailed.push(id);
          if (failing.has(id)) {
            return Effect.fail(broken(id, "refused"));
          }
          return gone.has(id)
            ? Effect.fail(missing(id, "closed"))
            : Effect.succeed(posting(id));
        }
      );

      for (const listing of listings) {
        const had = saved.get(listing.board) ?? new Set();
        const open = [...new Set(listing.ids)];
        listed.set(listing.board, open);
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

        const asked = open.filter((id) => !had.has(id));
        expect(detailed).toStrictEqual(asked);
        const kept = open.filter(
          (id) => had.has(id) || (!failing.has(id) && !gone.has(id))
        );
        saved.set(listing.board, new Set(kept));
        expect(Result.getOrUndefined(found)).toStrictEqual(
          asked.some((id) => failing.has(id)) ? undefined : kept.map(posting)
        );
      }
    })
  );
});

describe("annual", () => {
  it("turns pay by the hour, week or month into pay by the year, however the board spells it", () => {
    expect(annual(50, 60, "usd", "per-hour-wage")).toStrictEqual({
      currency: "USD",
      max: 124_800,
      min: 104_000,
    });
    expect(annual(1000, 2000, "EUR", "WEEKLY")?.max).toBe(104_000);
    expect(annual(5000, 6000, "GBP", "1 MONTH")?.min).toBe(60_000);
    expect(annual(85, 85, "USD", "Hourly PhD Pay")?.max).toBe(176_800);
    expect(annual(90_000, 120_000, "USD", "1 YEAR")?.max).toBe(120_000);
  });

  it("takes a rate that would come to more than any rate pays as a year's pay", () => {
    expect(annual(251_000, 310_000, "USD", "Hourly PhD Pay")).toStrictEqual({
      currency: "USD",
      max: 310_000,
      min: 251_000,
    });
    expect(annual(140_000, 180_000, "USD", "per-month-salary")?.max).toBe(
      180_000
    );
    expect(annual(240, 240, "USD", "1 HOUR")?.max).toBe(499_200);
    expect(annual(241, 241, "USD", "1 HOUR")?.max).toBe(241);
    expect(annual(50_000, 50_000, "BRL", "1 MONTH")?.max).toBe(600_000);
    expect(annual(100_000, 120_000, "PKR", "per-month-salary")?.max).toBe(
      1_440_000
    );
  });

  it("takes a figure too small for a year, with no period named, as an hour's pay", () => {
    expect(annual(23, 25, "USD", "1 YEAR")?.max).toBe(52_000);
    expect(annual(99, 99, "USD")?.max).toBe(205_920);
    expect(annual(100, 100, "USD", "Pay Range")?.max).toBe(100);
  });

  it("takes a single figure as both ends of the range", () => {
    const flat = { currency: "USD", max: 90_000, min: 90_000 };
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
      ].map(statedPay)
    ).toStrictEqual([
      [{ currency: "USD", max: 220_000, min: 100_000 }],
      [{ currency: "USD", max: 200_000, min: 130_000 }],
      [{ currency: "CAD", max: 160_000, min: 130_000 }],
      [{ currency: "INR", max: 3_000_000, min: 1_800_000 }],
      [{ currency: "EUR", max: 84_000, min: 36_000 }],
      [{ currency: "USD", max: 114_400, min: 62_400 }],
      [{ currency: "USD", max: 120_000, min: 72_000 }],
    ]);
  });

  it("has no salary without a currency or an amount", () => {
    expect(annual(80_000, 90_000, null)).toBeNull();
    expect(annual(0, 0, "USD")).toBeNull();
    expect(annual(null, null, "USD")).toBeNull();
  });
});

describe("matches", () => {
  it("lists each board once, in lowercase, in the order it appears", () => {
    expect(
      matches("jobs.x.co/Beta jobs.x.co/acme jobs.x.co/beta", /x\.co\/(\w+)/gu)
    ).toStrictEqual(["beta", "acme"]);
  });
});
