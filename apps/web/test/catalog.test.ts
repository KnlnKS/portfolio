import { describe, expect, it } from "@effect/vitest";
import { ALL_COMPANIES, encodeDirectory } from "@portfolio/core/companies";
import { ALL_JOBS, encodeJobIndex, keyOfJob } from "@portfolio/core/jobs";
import type { IndexedJob } from "@portfolio/core/jobs";
import { gzip, linksOf } from "@portfolio/core/snapshot";
import { Context, Effect, Fiber, Layer } from "effect";
import { TestClock } from "effect/testing";

import { Catalog, answerable } from "../src/catalog.ts";
import { dataUrl } from "../src/data.ts";
import { site } from "./support.ts";

const ramp = {
  domain: "ramp.com",
  investors: [],
  logo: true,
  name: "Ramp",
  slug: "ramp",
};
const linear = {
  domain: "linear.app",
  investors: [],
  logo: false,
  name: "Linear",
  slug: "linear",
};

const PRIVATE = { status: "private" } as const;

const job = (company: number, title: string): IndexedJob => ({
  company,
  fn: null,
  level: null,
  places: [],
  postedAtMillis: 0,
  salary: null,
  title,
  workplace: "onsite",
});

const indexes = Effect.all({
  "companies.bin": gzip(
    encodeDirectory(
      [],
      [
        { ...ramp, ...PRIVATE, description: "", jobs: 2, newestHour: 0 },
        { ...linear, ...PRIVATE, description: "", jobs: 1, newestHour: 0 },
      ]
    )
  ),
  "index.bin": gzip(
    encodeJobIndex({
      companies: [ramp, linear].map((company) => ({ ...company, ...PRIVATE })),
      investors: [],
      jobs: [job(0, "Engineer"), job(0, "Designer")],
    })
  ),
});

const searching = (
  files: Readonly<Record<string, BodyInit>>,
  started?: string
) => {
  const served = site(files);
  return Effect.map(
    Layer.build(Catalog.layerIndex(started).pipe(Layer.provide(served.layer))),
    (built) => ({ asked: served.asked, catalog: Context.get(built, Catalog) })
  );
};

const { path } = linksOf(ramp.slug);
const query = { ...ALL_JOBS, saved: ["ramp:42"], hidden: ["ramp:87"] };
const link = (id: string) => ({
  url: `https://a.co/${id}`,
  requisition: `ramp:${id}`,
});
const linksFor = (engineer: string, designer: string) =>
  JSON.stringify({
    [keyOfJob(ramp.slug, job(0, "Engineer"))]: link(engineer),
    [keyOfJob(ramp.slug, job(0, "Designer"))]: link(designer),
  });

describe("Catalog.layerIndex", () => {
  it.effect("downloads an index on the first search, and only then", () =>
    Effect.gen(function* once() {
      const { asked, catalog } = yield* searching(yield* indexes);
      expect(asked).toStrictEqual([]);

      const jobs = yield* catalog.jobs(ALL_JOBS);
      const designers = yield* catalog.jobs({ ...ALL_JOBS, q: "designer" });
      expect([jobs.jobs, designers.jobs]).toStrictEqual([2, 1]);
      expect(designers.groups[0]).toMatchObject({
        company: ramp,
        rows: [[{ title: "Designer" }]],
      });
      expect(asked).toStrictEqual(["index.bin"]);

      const companies = yield* catalog.companies(ALL_COMPANIES);
      expect(companies.rows.map(({ slug }) => slug)).toStrictEqual([
        "ramp",
        "linear",
      ]);
      expect(asked).toStrictEqual(["index.bin", "companies.bin"]);
    })
  );

  it.effect(
    "reads one employer on Save and remembers the selected posting across searches",
    () =>
      Effect.gen(function* save() {
        const { asked, catalog } = yield* searching({
          ...(yield* indexes),
          [path]: linksFor("87", "42"),
        });
        const jobs = yield* catalog.jobs({ ...ALL_JOBS, q: "designer" });
        expect(asked).toStrictEqual(["index.bin"]);
        const key = jobs.groups[0]?.rows[0]?.[0].key ?? "";
        const saved = yield* catalog.identify(key);
        expect(saved).toBe("ramp:42");
        const selected = yield* catalog.jobs({
          ...ALL_JOBS,
          saved: ["ramp:42"],
          only: "saved",
        });
        expect(selected.groups[0]?.rows).toMatchObject([
          [{ key, ...link("42") }],
        ]);
        expect(yield* catalog.identify("ramp-gone")).toBeNull();
        expect(asked).toStrictEqual(["index.bin", path]);
      })
  );

  it.effect("skips saved companies that left the snapshot", () =>
    Effect.gen(function* closed() {
      const { asked, catalog } = yield* searching(yield* indexes);
      const found = yield* catalog.jobs({
        ...ALL_JOBS,
        only: "saved",
        saved: ["closed:42"],
      });
      expect(found.jobs).toBe(0);
      expect(asked).toStrictEqual(["index.bin"]);
    })
  );

  it.effect("retries a lost link file and reuses it on the next search", () =>
    Effect.gen(function* preferences() {
      const files: Record<string, BodyInit> = { ...(yield* indexes) };
      const { asked, catalog } = yield* searching(files);
      yield* catalog.jobs(ALL_JOBS);
      const first = yield* Effect.forkChild(catalog.jobs(query));
      yield* TestClock.adjust("1 millis");
      files[path] = linksFor("87", "42");
      yield* TestClock.adjust("1 second");
      expect((yield* Fiber.join(first)).counts.only).toStrictEqual({
        saved: 1,
        hidden: 1,
      });
      yield* catalog.jobs({ ...query, only: "saved" });
      expect(asked.toSorted()).toStrictEqual(
        ["index.bin", path, path].toSorted()
      );
    })
  );

  it.effect(
    "follows edited postings and drops closed requisitions across snapshots",
    () =>
      Effect.gen(function* changed() {
        for (const [engineer, designer, saved, hidden] of [
          ["42", "87", ["Engineer"], 1],
          ["42", "42", ["Designer", "Engineer"], 0],
          ["87", "42", ["Designer"], 1],
          ["87", "99", [], 1],
        ] as const) {
          const { catalog } = yield* searching({
            ...(yield* indexes),
            [path]: linksFor(engineer, designer),
          });
          const found = yield* catalog.jobs({ ...query, only: "saved" });
          for (const row of found.groups.flatMap(({ rows }) => rows.flat())) {
            expect(row.requisition).toBe("ramp:42");
          }
          expect(
            found.groups
              .flatMap(({ rows }) => rows.flat().map(({ title }) => title))
              .toSorted()
          ).toStrictEqual(saved);
          expect((yield* catalog.jobs(query)).jobs).toBe(2 - hidden);
        }
      })
  );

  it.effect("opens an index once the loader has started it", () =>
    Effect.gen(function* early() {
      const { asked, catalog } = yield* searching(
        yield* indexes,
        dataUrl("companies.bin")
      );
      yield* Effect.yieldNow;
      expect(asked).toStrictEqual(["companies.bin"]);

      yield* catalog.companies(ALL_COMPANIES);
      expect(asked).toStrictEqual(["companies.bin"]);
    })
  );

  it.effect(
    "downloads an index once though typing drops the first search",
    () =>
      Effect.gen(function* typing() {
        const { asked, catalog } = yield* searching(yield* indexes);
        const dropped = yield* Effect.forkChild(catalog.jobs(ALL_JOBS));
        yield* Effect.yieldNow;
        expect(asked).toStrictEqual(["index.bin"]);

        yield* Fiber.interrupt(dropped);
        yield* catalog.jobs(ALL_JOBS);
        expect(asked).toStrictEqual(["index.bin"]);
      })
  );

  it.effect("downloads an index again after a download failed", () =>
    Effect.gen(function* retried() {
      const files: Record<string, BodyInit> = {};
      const { catalog } = yield* searching(files);
      const failure = yield* Effect.flip(catalog.jobs(ALL_JOBS));
      expect(failure.path).toBe("index.bin");

      Object.assign(files, yield* indexes);
      expect((yield* catalog.jobs(ALL_JOBS)).jobs).toBe(2);
    })
  );
});

describe("answerable", () => {
  it("lets the first page answer only the unfiltered query", () => {
    const filtered = { ...ALL_JOBS, fn: ["design" as const] };
    expect(answerable(false, { ...ALL_JOBS, fn: [] }, ALL_JOBS)).toBeDefined();
    expect(answerable(false, filtered, ALL_JOBS)).toBeUndefined();
    expect(answerable(true, filtered, ALL_JOBS)).toBe(filtered);
  });
});
