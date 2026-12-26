import {
  ALL_COMPANIES,
  encodeDirectory,
  decodeDirectory,
  searchCompanies,
} from "@portfolio/core/companies";
import { GROUPS_PER_PAGE, PAGE_SIZE, epochHour } from "@portfolio/core/domain";
import type { CompanyDetail } from "@portfolio/core/domain";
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
  LOGO_DIRECTORY,
  OVERVIEW,
  SNAPSHOT_DIRECTORY,
  gzip,
  logoPath,
} from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { byName } from "@portfolio/core/text";
import { Effect, FileSystem, Path, Schema } from "effect";

import type { Listed } from "./claims.ts";
import type { NormalizedJob } from "./normalize.ts";
import type { Firm } from "./vc/connector.ts";

const FILES_AT_ONCE = 32;

const encoder = new TextEncoder();

export const writeSnapshot = Effect.fn("writeSnapshot")(function* writeSnapshot(
  root: string,
  input: {
    readonly investors: readonly Firm[];
    readonly logos: ReadonlyMap<string, Uint8Array>;
    readonly results: readonly {
      readonly company: Listed & { readonly describedBy: string };
      readonly jobs: readonly NormalizedJob[];
    }[];
    readonly hour: number;
  }
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const data = path.join(root, SNAPSHOT_DIRECTORY);
  const logos = path.join(root, LOGO_DIRECTORY);
  const hasLogo = ({ domain }: { readonly domain: string }) =>
    input.logos.has(domain);

  const writeJson = <A>({ path: file, schema }: SnapshotFile<A>, value: A) =>
    Schema.encodeEffect(Schema.fromJsonString(schema))(value).pipe(
      Effect.orDie,
      Effect.flatMap((json) => fs.writeFileString(path.join(data, file), json))
    );

  const investors = input.investors
    .map((firm) => ({ ...firm, logo: hasLogo(firm) }))
    .toSorted((a, b) => byName(a.name, b.name));
  const companies = input.results.map(
    ({ company: { describedBy, ...company }, jobs }) => ({
      company: {
        ...company,
        jobs: new Set(jobs.map(({ role }) => role)).size,
        logo: hasLogo(company),
      },
      describedBy,
      newestHour: epochHour(
        Math.max(0, ...jobs.map(({ postedAtMillis }) => postedAtMillis ?? 0))
      ),
      postings: jobs,
    })
  );
  const indexBytes = encodeJobIndex({
    companies: companies.map(({ company }) => company),
    investors,
    jobs: companies.flatMap(({ postings }, company) =>
      postings.map((job) => ({ ...job, company }))
    ),
  });
  const index = decodeJobIndex(indexBytes.buffer);
  const directoryBytes = encodeDirectory(
    investors,
    companies.map(({ company, newestHour }) => ({ ...company, newestHour }))
  );
  const directory = decodeDirectory(directoryBytes.buffer);

  const shown = Object.fromEntries(
    companies.map(({ company }) => [company.slug, PAGE_SIZE])
  );
  const open = new Map(
    Array.from(
      { length: Math.ceil(companies.length / GROUPS_PER_PAGE) },
      (_, page) =>
        searchJobs(index, { ...ALL_JOBS, page: page + 1, shown }, input.hour)
          .groups
    )
      .flat()
      .map(({ company, rows, total }) => [company.slug, { rows, total }])
  );
  const shards = new Map(shardPaths().map((file) => [file, [""]]));
  for (const { company, describedBy } of companies) {
    const detail: CompanyDetail = {
      company,
      describedBy,
      investors: investors.filter(({ slug }) =>
        company.investors.includes(slug)
      ),
      jobs: open.get(company.slug) ?? { rows: [], total: 0 },
    };
    shards.get(shardPath(company.slug))?.push(shardLine(company.slug, detail));
  }

  yield* Effect.forEach(
    [data, logos],
    (folder) => fs.remove(folder, { force: true, recursive: true }),
    { discard: true }
  );
  yield* Effect.forEach(
    [path.join(data, "companies"), logos],
    (folder) => fs.makeDirectory(folder, { recursive: true }),
    { discard: true }
  );
  yield* Effect.forEach(
    shards,
    ([file, lines]) =>
      gzip(encoder.encode(lines.join(""))).pipe(
        Effect.flatMap((zipped) => fs.writeFile(path.join(data, file), zipped))
      ),
    { concurrency: FILES_AT_ONCE, discard: true }
  );
  yield* Effect.forEach(
    input.logos,
    ([domain, bytes]) => fs.writeFile(path.join(root, logoPath(domain)), bytes),
    { concurrency: FILES_AT_ONCE, discard: true }
  );

  yield* Effect.all(
    [
      fs.writeFile(path.join(data, JOB_INDEX), yield* gzip(indexBytes)),
      fs.writeFile(
        path.join(data, COMPANY_DIRECTORY),
        yield* gzip(directoryBytes)
      ),
      writeJson(FIRST_COMPANIES, searchCompanies(directory, ALL_COMPANIES)),
      writeJson(FIRST_JOBS, searchJobs(index, ALL_JOBS, input.hour)),
      writeJson(OVERVIEW, index.meta),
    ],
    { discard: true }
  );
  return { companies: companies.length, jobs: index.count };
});
