import { describe, expect, it } from "@effect/vitest";
import { Effect, Result, Schema } from "effect";

import { annual, incremental, matches } from "../src/ats/connector.ts";
import type { Posting } from "../src/ats/connector.ts";
import { broken } from "../src/http.ts";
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

const Id = Schema.Literals(["a", "b", "c", "d", "e"]);
const Listing = Schema.Struct({
  board: Schema.Literals(["acme", "eu:acme"]),
  failing: Schema.Array(Id),
  ids: Schema.Array(Id),
});

describe("incremental", () => {
  it.effect.prop(
    "fetches a posting until it has it once, for as long as its board lists it",
    { listings: Schema.Array(Listing) },
    Effect.fnUntraced(function* runs({ listings }) {
      const store = memory();
      const listed = new Map<string, readonly string[]>();
      const saved = new Map<string, ReadonlySet<string>>();
      const failing = new Set<string>();
      const detailed: string[] = [];
      const postings = incremental(
        "lever",
        (board) =>
          Effect.succeed((listed.get(board) ?? []).map((id) => ({ id }))),
        (_board, { id }) => {
          detailed.push(id);
          return failing.has(id)
            ? Effect.fail(broken(id, "refused"))
            : Effect.succeed(posting(id));
        }
      );

      for (const listing of listings) {
        const had = saved.get(listing.board) ?? new Set();
        const open = [...new Set(listing.ids)];
        listed.set(listing.board, open);
        failing.clear();
        for (const id of listing.failing) {
          failing.add(id);
        }
        detailed.length = 0;

        const found = yield* Effect.result(
          postings(listing.board).pipe(Effect.provide(store.layer))
        );

        const asked = open.filter((id) => !had.has(id));
        expect(detailed).toStrictEqual(asked);
        const kept = open.filter((id) => had.has(id) || !failing.has(id));
        saved.set(listing.board, new Set(kept));
        expect(Result.getOrUndefined(found)).toStrictEqual(
          asked.some((id) => failing.has(id)) ? undefined : open.map(posting)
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
