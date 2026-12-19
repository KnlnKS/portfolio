import { describe, expect, it } from "@effect/vitest";
import { ALL_COMPANIES, encodeDirectory } from "@portfolio/core/companies";
import { ALL_JOBS, encodeJobIndex } from "@portfolio/core/jobs";
import type { IndexedJob } from "@portfolio/core/jobs";
import { gzip } from "@portfolio/core/snapshot";
import { Effect, Layer } from "effect";

import { Catalog, answerable } from "../src/catalog.ts";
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

const job = (company: number, title: string): IndexedJob => ({
  company,
  fn: null,
  level: null,
  places: [],
  posting: title,
  postedAtMillis: 0,
  salary: null,
  title,
  url: "",
  workplace: "onsite",
});

const indexes = Effect.all({
  "companies.bin": gzip(
    encodeDirectory(
      [],
      [
        { ...ramp, description: "", jobs: 2, newestHour: 0, status: null },
        { ...linear, description: "", jobs: 0, newestHour: 0, status: null },
      ]
    )
  ),
  "index.bin": gzip(
    encodeJobIndex({
      companies: [ramp, linear].map((company) => ({
        ...company,
        status: null,
      })),
      investors: [],
      jobs: [job(0, "Engineer"), job(0, "Designer")],
      syncedAt: "2026-01-01",
    })
  ),
});

const searching = (files: Readonly<Record<string, BodyInit>>) => {
  const served = site(files);
  return Effect.map(
    Effect.provide(
      Catalog,
      Catalog.layerIndex.pipe(Layer.provide(served.layer))
    ),
    (catalog) => ({ asked: served.asked, catalog })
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
        rows: [{ title: "Designer" }],
      });
      expect(asked).toStrictEqual(["index.bin"]);

      const companies = yield* catalog.companies(ALL_COMPANIES);
      const hiring = yield* catalog.companies({
        ...ALL_COMPANIES,
        hiring: true,
      });
      expect(companies.rows.map(({ slug }) => slug)).toStrictEqual([
        "ramp",
        "linear",
      ]);
      expect(hiring.rows.map(({ slug }) => slug)).toStrictEqual(["ramp"]);
      expect(asked).toStrictEqual(["index.bin", "companies.bin"]);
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

const firstJobs = {
  companies: 2,
  counts: { fn: [], investors: [], level: [], status: [], workplace: [] },
  groups: [],
  jobs: 9,
};

describe("Catalog.layerFirstPage", () => {
  it.effect("answers with the first page the sync wrote", () =>
    Effect.gen(function* firstPage() {
      const served = site({
        "companies.json": '{"rows":[],"total":7}',
        "jobs.json": JSON.stringify(firstJobs),
      });
      const catalog = yield* Effect.provide(
        Catalog,
        Catalog.layerFirstPage.pipe(Layer.provide(served.layer))
      );
      expect(yield* catalog.jobs(ALL_JOBS)).toStrictEqual(firstJobs);
      expect(yield* catalog.companies(ALL_COMPANIES)).toStrictEqual({
        rows: [],
        total: 7,
      });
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
