import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { annual, incremental, matches } from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import { memory } from "./support.ts";

const posting = (id: string): Posting => ({
  department: "",
  description: "",
  employment: "",
  id,
  locations: [],
  salary: null,
  title: id,
  url: `https://jobs.example/${id}`,
  workplace: null,
});

const Listing = Schema.Struct({
  board: Schema.Literals(["acme", "eu:acme"]),
  ids: Schema.Array(Schema.Literals(["a", "b", "c", "d", "e"])),
});

describe("incremental", () => {
  it.effect.prop(
    "fetches a posting once for as long as its board keeps listing it",
    { listings: Schema.Array(Listing) },
    Effect.fnUntraced(function* runs({ listings }) {
      const store = memory();
      const listed = new Map<string, readonly string[]>();
      const detailed: string[] = [];
      const postings = incremental(
        "lever",
        (board) =>
          Effect.succeed((listed.get(board) ?? []).map((id) => ({ id }))),
        (_board, { id }) =>
          Effect.sync(() => {
            detailed.push(id);
            return posting(id);
          })
      );

      for (const { board, ids } of listings) {
        const before = listed.get(board) ?? [];
        const open = [...new Set(ids)];
        listed.set(board, open);
        detailed.length = 0;

        const found = yield* postings(board).pipe(Effect.provide(store.layer));

        expect(found).toStrictEqual(open.map(posting));
        expect(detailed).toStrictEqual(
          open.filter((id) => !before.includes(id))
        );
      }
    })
  );
});

describe("annual", () => {
  it("turns pay by the hour, week or month into pay by the year", () => {
    expect(annual(50, 60, "usd", "hour")).toStrictEqual({
      currency: "USD",
      max: 124_800,
      min: 104_000,
    });
    expect(annual(1000, 2000, "EUR", "week")?.max).toBe(104_000);
    expect(annual(5000, 6000, "GBP", "month")?.min).toBe(60_000);
  });

  it("takes a single figure as both ends of the range", () => {
    const flat = { currency: "USD", max: 90_000, min: 90_000 };
    expect(annual(null, 90_000, "USD")).toStrictEqual(flat);
    expect(annual(90_000, undefined, "USD")).toStrictEqual(flat);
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
