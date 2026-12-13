import {
  ALL_COMPANIES,
  encodeDirectory,
  decodeDirectory,
  searchCompanies,
} from "@portfolio/core/companies";
import { epochHour } from "@portfolio/core/domain";
import type {
  CompanyDetail,
  CompanyRow,
  Investor,
} from "@portfolio/core/domain";
import {
  SHARDS,
  hash32,
  jobKey,
  shardLine,
  shardPath,
  shardPaths,
  sortedShard,
} from "@portfolio/core/ids";
import type { ShardKind } from "@portfolio/core/ids";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  searchJobs,
} from "@portfolio/core/jobs";
import type { Overview } from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
  OVERVIEW,
  gzip,
} from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { Effect, FileSystem, Path, Schema, Semaphore, Struct } from "effect";

import type { NormalizedJob } from "./normalize.ts";

const FLUSH_AT = 32 * 1024 * 1024;
const FILES_AT_ONCE = 32;
const KINDS = Struct.keys(SHARDS);

const encoder = new TextEncoder();

export const openSnapshot = Effect.fn("openSnapshot")(function* openSnapshot(
  root: string
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const lock = yield* Semaphore.make(1);
  const appended = new Set<string>();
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
        ([file, lines]) => {
          appended.add(file);
          return fs.writeFileString(path.join(root, file), lines.join(""), {
            flag: "a",
          });
        },
        { concurrency: FILES_AT_ONCE, discard: true }
      );
    })
  );

  const add = (kind: ShardKind, id: number, key: string, record: unknown) =>
    Effect.suspend(() => {
      const file = shardPath(kind, id);
      const line = shardLine(key, record);
      const lines = pending.get(file);
      if (lines) {
        lines.push(line);
      } else {
        pending.set(file, [line]);
      }
      buffered += line.length;
      return buffered > FLUSH_AT ? flush : Effect.void;
    });

  const seal = (kind: ShardKind, keep: (key: string) => boolean) =>
    Effect.forEach(
      shardPaths(kind),
      (file) =>
        (appended.has(file)
          ? fs.readFileString(path.join(root, file))
          : Effect.succeed("")
        ).pipe(
          Effect.flatMap((shard) =>
            gzip(encoder.encode(sortedShard(shard, keep)))
          ),
          Effect.flatMap((zipped) =>
            fs.writeFile(path.join(root, file), zipped)
          )
        ),
      { concurrency: FILES_AT_ONCE, discard: true }
    );

  const writeJson = <A>({ path: file, schema }: SnapshotFile<A>, value: A) =>
    Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
      Effect.orDie,
      Effect.flatMap((json) => fs.writeFileString(path.join(root, file), json))
    );

  const finish = Effect.fn("snapshot.finish")(function* finish(input: {
    readonly investors: readonly Investor[];
    readonly results: readonly {
      readonly company: Omit<CompanyRow, "jobs"> & {
        readonly describedBy: string;
      };
      readonly jobs: readonly NormalizedJob["job"][];
    }[];
    readonly syncedAt: string;
    readonly hour: number;
  }) {
    const companies = input.results.map(
      ({ company: { describedBy, ...company }, jobs }) => ({
        company: {
          ...company,
          jobs: new Set(jobs.map(({ role }) => role)).size,
        },
        describedBy,
        newestHour: epochHour(
          Math.max(0, ...jobs.map(({ postedAtMillis }) => postedAtMillis))
        ),
      })
    );
    const rows = companies.map(({ company }) => company);
    const hiring = input.results.filter(({ jobs }) => jobs.length > 0);
    const indexBytes = encodeJobIndex({
      companies: hiring.map(({ company }) => company),
      investors: input.investors,
      jobs: hiring.flatMap(({ jobs }, company) =>
        jobs.map((job) => ({ ...job, company }))
      ),
      syncedAt: input.syncedAt,
    });
    const index = decodeJobIndex(indexBytes.buffer);
    const directoryBytes = encodeDirectory(
      input.investors,
      companies.map(({ company, newestHour }) => ({ ...company, newestHour }))
    );
    const directory = decodeDirectory(directoryBytes.buffer);

    for (const { company, describedBy } of companies) {
      const [open] =
        company.jobs > 0
          ? searchJobs(
              index,
              { ...ALL_JOBS, company: company.slug },
              input.hour
            ).groups
          : [];
      const detail: CompanyDetail = {
        company,
        describedBy,
        investors: input.investors.filter(({ slug }) =>
          company.investors.includes(slug)
        ),
        jobs: { rows: open?.rows ?? [], total: open?.total ?? 0 },
      };
      yield* add("companies", hash32(company.slug), company.slug, detail);
    }
    yield* flush;
    const listed = new Set(
      hiring.flatMap(({ company, jobs }) =>
        jobs.map(({ id }) => jobKey(company.slug, id))
      )
    );
    yield* seal("companies", () => true);
    yield* seal("jobs", (key) => listed.has(key));

    const overview: Overview = {
      companies: hiring.length,
      investors: input.investors.map((investor) => {
        const backed = rows.filter(({ investors }) =>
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
    yield* Effect.all(
      [
        fs.writeFile(path.join(root, JOB_INDEX), yield* gzip(indexBytes)),
        fs.writeFile(
          path.join(root, COMPANY_DIRECTORY),
          yield* gzip(directoryBytes)
        ),
        writeJson(FIRST_COMPANIES, searchCompanies(directory, ALL_COMPANIES)),
        writeJson(FIRST_JOBS, searchJobs(index, ALL_JOBS, input.hour)),
        writeJson(OVERVIEW, overview),
      ],
      { discard: true }
    );
    return { companies: hiring.length, jobs: index.count };
  });

  return { add, finish };
});
