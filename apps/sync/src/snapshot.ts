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
import { shardLine, shardPath, shardPaths } from "@portfolio/core/ids";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  searchJobs,
} from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
  OVERVIEW,
  gzip,
} from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { byName } from "@portfolio/core/text";
import { Effect, FileSystem, Path, Schema } from "effect";

import type { NormalizedJob } from "./normalize.ts";

const FILES_AT_ONCE = 32;

const encoder = new TextEncoder();

export const writeSnapshot = Effect.fn("writeSnapshot")(function* writeSnapshot(
  root: string,
  input: {
    readonly investors: readonly Investor[];
    readonly results: readonly {
      readonly company: Omit<CompanyRow, "jobs"> & {
        readonly describedBy: string;
      };
      readonly jobs: readonly NormalizedJob[];
    }[];
    readonly syncedAt: string;
    readonly hour: number;
  }
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const writeJson = <A>({ path: file, schema }: SnapshotFile<A>, value: A) =>
    Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
      Effect.orDie,
      Effect.flatMap((json) => fs.writeFileString(path.join(root, file), json))
    );

  const investors = input.investors.toSorted((a, b) => byName(a.name, b.name));
  const companies = input.results.map(
    ({ company: { describedBy, ...company }, jobs }) => ({
      company: {
        ...company,
        jobs: new Set(jobs.map(({ role }) => role)).size,
      },
      describedBy,
      newestHour: epochHour(
        Math.max(0, ...jobs.map(({ postedAtMillis }) => postedAtMillis ?? 0))
      ),
    })
  );
  const hiring = input.results.filter(({ jobs }) => jobs.length > 0);
  const indexBytes = encodeJobIndex({
    companies: hiring.map(({ company }) => company),
    investors,
    jobs: hiring.flatMap(({ jobs }, company) =>
      jobs.map((job) => ({ ...job, company }))
    ),
    syncedAt: input.syncedAt,
  });
  const index = decodeJobIndex(indexBytes.buffer);
  const directoryBytes = encodeDirectory(
    investors,
    companies.map(({ company, newestHour }) => ({ ...company, newestHour }))
  );
  const directory = decodeDirectory(directoryBytes.buffer);

  const shards = new Map(shardPaths().map((file) => [file, [""]]));
  for (const { company, describedBy } of companies) {
    const [open] =
      company.jobs > 0
        ? searchJobs(index, { ...ALL_JOBS, company: company.slug }, input.hour)
            .groups
        : [];
    const detail: CompanyDetail = {
      company,
      describedBy,
      investors: investors.filter(({ slug }) =>
        company.investors.includes(slug)
      ),
      jobs: { rows: open?.rows ?? [], total: open?.total ?? 0 },
    };
    shards.get(shardPath(company.slug))?.push(shardLine(company.slug, detail));
  }

  yield* fs.remove(root, { force: true, recursive: true });
  yield* fs.makeDirectory(path.join(root, "companies"), { recursive: true });
  yield* Effect.forEach(
    shards,
    ([file, lines]) =>
      gzip(encoder.encode(lines.join(""))).pipe(
        Effect.flatMap((zipped) => fs.writeFile(path.join(root, file), zipped))
      ),
    { concurrency: FILES_AT_ONCE, discard: true }
  );

  yield* Effect.all(
    [
      fs.writeFile(path.join(root, JOB_INDEX), yield* gzip(indexBytes)),
      fs.writeFile(
        path.join(root, COMPANY_DIRECTORY),
        yield* gzip(directoryBytes)
      ),
      writeJson(FIRST_COMPANIES, searchCompanies(directory, ALL_COMPANIES)),
      writeJson(FIRST_JOBS, searchJobs(index, ALL_JOBS, input.hour)),
      writeJson(OVERVIEW, index.meta),
    ],
    { discard: true }
  );
  return { companies: hiring.length, jobs: index.count };
});
