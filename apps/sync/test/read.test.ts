import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Reading } from "../src/board.ts";
import { Prepared } from "../src/normalize.ts";
import { Batch, readCompanies } from "../src/read.ts";
import type { Company } from "../src/read.ts";
import { effective, UNSEARCHED } from "../src/records.ts";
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
    "skips exact marketplace titles only for the employer that excludes them",
    () =>
      Effect.gen(function* excludedTitles() {
        const company = owner("one");
        const { owns } = effective({
          ...UNSEARCHED,
          ...company,
          override: {
            departments: ["-Partners"],
            excludedTitles: ["Design Partners"],
            why: "Freelance referrals",
          },
        });
        const site = web(() =>
          Response.json(
            [
              ["Design  Partners ", "two"],
              ["Design Partners Lead", "two"],
              ["Designer", "Partners"],
            ].map(([title, name], id) => ({
              absolute_url: `https://jobs.gem.com/shared/${id}`,
              departments: [{ name }],
              id: String(id),
              title,
            }))
          )
        );
        const { jobs } = yield* readCompanies([
          { ...company, owns },
          owner("two"),
        ]).pipe(Effect.provide([site.layer, memory().layer]));
        expect(jobs["one.com"]?.map(({ job }) => job.title)).toStrictEqual([
          "Design Partners Lead",
        ]);
        expect(jobs["two.com"]?.map(({ job }) => job.title)).toStrictEqual([
          "Design Partners",
          "Design Partners Lead",
        ]);
      })
  );

  it.effect.prop(
    "keeps unclassified jobs and omits companies with only retail, trades or clinical jobs",
    { postings: Schema.Array(Prepared) },
    Effect.fnUntraced(function* publish({ postings }) {
      const hidden = new Set(["retail", "trades", "clinical"]);
      const visible = postings.filter(
        ({ job }) => job.fn === null || !hidden.has(job.fn)
      );
      const rows = yield* combine(
        [owner("one")],
        [{ asked: [], jobs: { "one.com": postings } }]
      );
      expect(rows.map(({ jobs }) => jobs)).toStrictEqual(
        visible.length ? [visible] : []
      );
    })
  );

  it.effect("each hiring system starts even when the others are busy", () =>
    Effect.gen(function* independent() {
      const site = slow(() => Response.json([]));
      const companies = Array.from({ length: 16 }, (_, i) =>
        owner(String(i), String(i))
      );
      const others = [
        "lever",
        "ashby",
        "greenhouse",
        "rippling",
        "bamboohr",
        "dover",
        "zoho",
        "breezy",
      ] as const;
      const reader = yield* readCompanies([
        ...companies,
        ...others.map((ats) => ({
          ...owner(ats),
          board: { ats, board: "acme" },
        })),
      ]).pipe(
        Effect.provide([site.layer, memory().layer, Reading.layer]),
        Effect.forkChild
      );
      yield* TestClock.adjust("2 seconds");
      yield* Fiber.join(reader);
      expect(site.atOnce.most).toBe(companies.length + others.length);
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
