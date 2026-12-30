import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Reading } from "../src/board.ts";
import { Batch, readCompanies } from "../src/read.ts";
import type { Company } from "../src/read.ts";
import { combine } from "../src/sync.ts";
import { memory, slow, web } from "./support.ts";

const owner = (name: string, board = "shared"): Company => ({
  board: { ats: "gem", board },
  describedBy: "",
  description: "",
  domain: `${name}.com`,
  guessed: false,
  investors: ["a16z"],
  name,
  owns: (department) => department === name,
  part: name,
  place: null,
  searched: null,
  slug: name,
  status: "private",
});

describe("board readers", () => {
  it.effect(
    "one system occupying every slot does not stall a second system",
    () =>
      Effect.gen(function* independent() {
        const site = slow(() => Response.json([]));
        const companies = Array.from({ length: 16 }, (_, i) =>
          owner(String(i), String(i))
        );
        const reader = yield* readCompanies([
          ...companies,
          {
            ...owner("other"),
            board: { ats: "lever", board: "other" },
          },
        ]).pipe(
          Effect.provide([site.layer, memory().layer, Reading.layer]),
          Effect.forkChild
        );
        yield* TestClock.adjust("2 seconds");
        yield* Fiber.join(reader);
        expect(site.atOnce.most).toBe(17);
      })
  );

  it.effect(
    "reads a shared board once and reunites its departments in company order",
    () =>
      Effect.gen(function* shared() {
        const site = web(() =>
          Response.json(
            ["one", "two"].map((name) => ({
              absolute_url: `https://jobs.gem.com/shared/${name}`,
              departments: [{ name }],
              id: name,
              title: "Engineer",
            }))
          )
        );
        const companies = [owner("one"), owner("idle", "own"), owner("two")];
        const batches = yield* Effect.forEach(["own", "shared"], (board) =>
          readCompanies(
            companies.filter((company) => company.board.board === board)
          ).pipe(
            Effect.flatMap((batch) =>
              Schema.decodeEffect(Schema.fromJsonString(Batch))(
                JSON.stringify(batch)
              )
            ),
            Effect.provide([site.layer, memory().layer])
          )
        );
        const rows = yield* combine(companies, batches);
        expect(site.asked).toHaveLength(2);
        expect(
          rows.map(({ company, jobs }) => [
            company.name,
            jobs.map(({ department }) => department),
          ])
        ).toStrictEqual([
          ["one", ["one"]],
          ["two", ["two"]],
        ]);
        for (const invalid of [batches.slice(1), [...batches, ...batches]]) {
          const result = yield* Effect.exit(combine(companies, invalid));
          expect(Exit.isFailure(result)).toBe(true);
        }
      })
  );
});
