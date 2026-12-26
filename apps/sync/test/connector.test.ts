import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber, Result, Schema } from "effect";
import { TestClock } from "effect/testing";

import { incremental, matches } from "../src/ats/connector.ts";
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

describe("matches", () => {
  it("lists each board once, in lowercase, in the order it appears", () => {
    expect(
      matches("jobs.x.co/Beta jobs.x.co/acme jobs.x.co/beta", /x\.co\/(\w+)/gu)
    ).toStrictEqual(["beta", "acme"]);
  });
});
