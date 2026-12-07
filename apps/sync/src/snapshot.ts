import {
  encodeDirectory,
  decodeDirectory,
  searchCompanies,
} from "@portfolio/core/companies";
import type {
  CompanyDetail,
  CompanyRow,
  Investor,
} from "@portfolio/core/domain";
import { hash32, shardLine, shardPath } from "@portfolio/core/ids";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  searchJobs,
} from "@portfolio/core/jobs";
import type { Overview } from "@portfolio/core/jobs";
import { Effect, FileSystem, Path, Semaphore } from "effect";

import type { NormalizedJob } from "./normalize.ts";

// Shard lines are buffered and appended in batches, so a sync holds a few
// megabytes of descriptions in memory instead of all of them. The shards are
// compressed in place once they are complete.
const FLUSH_AT = 32 * 1024 * 1024;
const KINDS = ["companies", "jobs"] as const;

const gzip = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(() =>
    new Response(
      new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))
    ).bytes()
  );

/** Writes the static files the site serves, under `root`. */
export const openSnapshot = Effect.fn("openSnapshot")(function* openSnapshot(
  root: string
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const lock = yield* Semaphore.make(1);
  let pending = new Map<string, string[]>();
  let buffered = 0;

  yield* fs.remove(root, { force: true, recursive: true });
  for (const kind of KINDS) {
    yield* fs.makeDirectory(path.join(root, kind), { recursive: true });
  }

  const flush = lock.withPermits(1)(
    Effect.suspend(() => {
      const batch = pending;
      pending = new Map();
      buffered = 0;
      return Effect.forEach(
        batch,
        ([file, lines]) =>
          fs.writeFileString(path.join(root, file), lines.join(""), {
            flag: "a",
          }),
        { concurrency: 32, discard: true }
      );
    })
  );

  const add = (file: string, key: string, record: unknown) => {
    const line = shardLine(key, record);
    pending.set(file, [...(pending.get(file) ?? []), line]);
    buffered += line.length;
    return buffered > FLUSH_AT ? flush : Effect.void;
  };

  const finish = Effect.fn("snapshot.finish")(function* finish(input: {
    readonly investors: readonly Investor[];
    readonly results: readonly {
      readonly company: Omit<CompanyRow, "jobs">;
      readonly jobs: readonly NormalizedJob["job"][];
    }[];
    readonly syncedAt: string;
    readonly today: number;
  }) {
    const companies = input.results.map(({ company, jobs }) => ({
      ...company,
      jobs: jobs.length,
    }));
    const hiring = companies.filter(({ jobs }) => jobs > 0);
    const indexBytes = encodeJobIndex({
      companies: hiring,
      investors: input.investors,
      jobs: input.results
        .filter(({ jobs }) => jobs.length > 0)
        .flatMap(({ jobs }, company) =>
          jobs.map((job) => ({ ...job, company }))
        )
        .toSorted((a, b) => b.at - a.at),
      syncedAt: input.syncedAt,
    });
    const index = decodeJobIndex(indexBytes.buffer);
    const directoryBytes = encodeDirectory(input.investors, companies);
    const directory = decodeDirectory(directoryBytes.buffer);

    for (const company of companies) {
      const detail: CompanyDetail = {
        company,
        investors: input.investors.filter(({ slug }) =>
          company.investors.includes(slug)
        ),
        jobs:
          company.jobs > 0
            ? searchJobs(
                index,
                { ...ALL_JOBS, company: company.slug },
                input.today
              )
            : { rows: [], total: 0 },
      };
      yield* add(
        shardPath("companies", hash32(company.slug)),
        company.slug,
        detail
      );
    }
    yield* flush;
    for (const kind of KINDS) {
      const files = yield* fs.readDirectory(path.join(root, kind));
      yield* Effect.forEach(
        files.map((file) => path.join(root, kind, file)),
        (file) =>
          fs.readFile(file).pipe(
            Effect.flatMap((bytes) => gzip(new Uint8Array(bytes))),
            Effect.flatMap((zipped) => fs.writeFile(file, zipped))
          ),
        { concurrency: 32, discard: true }
      );
    }

    const overview: Overview = {
      companies: hiring.length,
      investors: input.investors.map((investor) => {
        const backed = companies.filter(({ investors }) =>
          investors.includes(investor.slug)
        );
        return {
          ...investor,
          companies: backed.length,
          jobs: backed.reduce((sum, { jobs }) => sum + jobs, 0),
        };
      }),
      meta: index.meta,
    };
    // The unfiltered first pages, which the server renders without an index.
    const firstPages = {
      "companies.json": searchCompanies(directory, {
        hiring: false,
        investors: [],
        page: 1,
        q: "",
      }),
      "jobs.json": searchJobs(index, ALL_JOBS, input.today),
      "overview.json": overview,
    };

    yield* Effect.all(
      [
        fs.writeFile(path.join(root, "index.bin"), yield* gzip(indexBytes)),
        fs.writeFile(
          path.join(root, "companies.bin"),
          yield* gzip(directoryBytes)
        ),
        ...Object.entries(firstPages).map(([file, page]) =>
          fs.writeFileString(path.join(root, file), JSON.stringify(page))
        ),
      ],
      { discard: true }
    );
    return { companies: hiring.length, jobs: index.count };
  });

  return { add, finish };
});
