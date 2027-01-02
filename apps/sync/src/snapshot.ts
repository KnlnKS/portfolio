import {
  ALL_COMPANIES,
  encodeDirectory,
  decodeDirectory,
  searchCompanies,
} from "@portfolio/core/companies";
import { epochHour, linked } from "@portfolio/core/domain";
import type { CompanyDetail, JobLinks } from "@portfolio/core/domain";
import {
  SHARDS,
  requisitionKey,
  shardFile,
  shardLine,
  shardNumber,
} from "@portfolio/core/ids";
import {
  ALL_JOBS,
  companyPage,
  decodeJobIndex,
  encodeJobIndex,
  keyOfJob,
  searchJobs,
} from "@portfolio/core/jobs";
import {
  BROTLI_JOB_INDEX,
  COMPANY_DIRECTORY,
  DATA_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
  LOGO_DIRECTORY,
  OVERVIEW,
  SNAPSHOT_DIRECTORY,
  gzip,
  logoPath,
  linksOf,
  piped,
} from "@portfolio/core/snapshot";
import type { SnapshotFile } from "@portfolio/core/snapshot";
import { byName } from "@portfolio/core/text";
import { Array as Arr, Effect, FileSystem, Path, Schema } from "effect";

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
  let offset = 0;
  const companies = input.results.map(
    ({ company: { describedBy, ...company }, jobs }) => {
      const first = offset;
      offset += jobs.length;
      return {
        first,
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
      };
    }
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

  const firstPage = searchJobs(index, ALL_JOBS, input.hour);
  const firstGroups = new Map(
    firstPage.groups.map((group) => [group.company.slug, group])
  );
  const shards = Map.groupBy(companies, ({ company }) =>
    shardNumber(company.slug)
  );

  yield* Effect.forEach(
    [path.join(root, DATA_DIRECTORY), logos],
    (folder) => fs.remove(folder, { force: true, recursive: true }),
    { discard: true }
  );
  yield* Effect.forEach(
    [path.join(data, "companies"), path.join(data, "links"), logos],
    (folder) => fs.makeDirectory(folder, { recursive: true }),
    { discard: true }
  );
  yield* Effect.forEach(
    Arr.range(0, SHARDS - 1),
    Effect.fnUntraced(function* writeCompanies(shard) {
      const details: string[] = [];
      const entries = shards.get(shard) ?? [];
      for (const { company, describedBy, first, postings } of entries) {
        const { slug } = company;
        const byKey: JobLinks = Object.fromEntries(
          postings.map((job) => [
            keyOfJob(slug, job),
            {
              url: job.url,
              requisition: requisitionKey(slug, job.requisition),
            },
          ])
        );
        const linkOf = (key: string) => byKey[key] ?? null;
        const group = firstGroups.get(slug);
        if (group) {
          firstGroups.set(slug, { ...group, rows: linked(group.rows, linkOf) });
        }
        const { rows, total } = companyPage(
          index,
          slug,
          first,
          postings.length
        );
        const detail: CompanyDetail = {
          company,
          describedBy,
          investors: investors.filter((investor) =>
            company.investors.includes(investor.slug)
          ),
          jobs: { rows: linked(rows, linkOf), total },
        };
        details.push(shardLine(slug, detail));
        yield* writeJson(linksOf(slug), byKey);
      }
      yield* fs.writeFile(
        path.join(data, shardFile(shard)),
        yield* gzip(encoder.encode(details.join("")))
      );
    }),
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
        path.join(data, BROTLI_JOB_INDEX),
        yield* Effect.promise(() =>
          piped(indexBytes, new CompressionStream("brotli")).bytes()
        )
      ),
      fs.writeFile(
        path.join(data, COMPANY_DIRECTORY),
        yield* gzip(directoryBytes)
      ),
      writeJson(FIRST_COMPANIES, searchCompanies(directory, ALL_COMPANIES)),
      writeJson(FIRST_JOBS, {
        ...firstPage,
        groups: [...firstGroups.values()],
      }),
      writeJson(OVERVIEW, index.meta),
    ],
    { discard: true }
  );
  return { companies: companies.length, jobs: index.count };
});
