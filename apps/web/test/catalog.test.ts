import { describe, expect, it } from "@effect/vitest";
import { ALL_COMPANIES, encodeDirectory } from "@portfolio/core/companies";
import { ALL_JOBS, encodeJobIndex } from "@portfolio/core/jobs";
import type { IndexedJob } from "@portfolio/core/jobs";
import { gzip } from "@portfolio/core/snapshot";
import { Context, Deferred, Effect, Fiber, Layer } from "effect";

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
  started: Effect.Effect<string> = Effect.never
) => {
  const served = site(files);
  return Effect.map(
    Layer.build(Catalog.layerIndex(started).pipe(Layer.provide(served.layer))),
    (built) => ({ asked: served.asked, catalog: Context.get(built, Catalog) })
  );
};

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

  it.effect("opens an index once the loader has started it", () =>
    Effect.gen(function* early() {
      const started = yield* Deferred.make<string>();
      const { asked, catalog } = yield* searching(
        yield* indexes,
        Deferred.await(started)
      );
      yield* Effect.yieldNow;
      expect(asked).toStrictEqual([]);

      yield* Deferred.succeed(started, dataUrl("companies.bin"));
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
