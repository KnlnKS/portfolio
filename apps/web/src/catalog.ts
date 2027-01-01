import { decodeDirectory, searchCompanies } from "@portfolio/core/companies";
import type { CompanyQuery } from "@portfolio/core/companies";
import { epochHour, linked } from "@portfolio/core/domain";
import type { CompanyList, JobGroups, JobLinks } from "@portfolio/core/domain";
import { companyOfKey, companyOfRequisition } from "@portfolio/core/ids";
import { decodeJobIndex, searchJobs } from "@portfolio/core/jobs";
import type { JobQuery } from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
  linksOf,
} from "@portfolio/core/snapshot";
import { Clock, Context, Effect, Equal, Fiber, Layer, Schedule } from "effect";

import { cacheSuccess, Data, dataUrl } from "./data.ts";
import type { DataError } from "./data.ts";

export const answerable = <Query>(
  live: boolean,
  query: Query,
  unfiltered: Query
) => (live || Equal.equals(query, unfiltered) ? query : undefined);

const postingLookup = (data: Data["Service"]) => {
  const postings = new Map<
    string,
    { keys: Map<string, string[]>; links: JobLinks }
  >();
  const retry = Schedule.exponential("300 millis");
  const keys = (id: string) =>
    postings.get(companyOfRequisition(id))?.keys.get(id) ?? [];
  const load = (slug: string) =>
    data.read(linksOf(slug)).pipe(
      Effect.retry({ schedule: retry, times: 2 }),
      Effect.map((links) => {
        postings.set(slug, {
          links,
          keys: Map.groupBy(
            Object.keys(links),
            (key) => links[key]?.requisition ?? ""
          ),
        });
        return links;
      }),
      Effect.orElseSucceed(() => null)
    );
  const identify = (key: string) => {
    const slug = companyOfKey(key);
    const file = postings.get(slug);
    return Effect.map(
      file ? Effect.succeed(file.links) : load(slug),
      (links) => links?.[key]?.requisition ?? null
    );
  };
  const resolve = Effect.fnUntraced(function* resolve(
    query: JobQuery,
    companies: ReadonlyMap<string, number>
  ) {
    const missing = new Set(
      [...query.saved, ...query.hidden]
        .map(companyOfRequisition)
        .filter((slug) => companies.has(slug) && !postings.has(slug))
    );
    if (missing.size) {
      yield* Effect.forEach(missing, load, { concurrency: 6, discard: true });
    }
    return {
      ...query,
      saved: query.saved.flatMap(keys),
      hidden: query.hidden.flatMap(keys),
    };
  });
  const attach = (group: JobGroups["groups"][number]) => {
    const entry = postings.get(group.company.slug);
    return entry
      ? {
          ...group,
          rows: linked(group.rows, (key) => entry.links[key] ?? null),
        }
      : group;
  };
  return { resolve, attach, identify };
};

export class Catalog extends Context.Service<
  Catalog,
  {
    readonly identify: (key: string) => Effect.Effect<string | null>;
    readonly companies: (
      query: CompanyQuery
    ) => Effect.Effect<CompanyList, DataError>;
    readonly jobs: (query: JobQuery) => Effect.Effect<JobGroups, DataError>;
  }
>()("web/Catalog") {
  static readonly layerIndex = (started?: string) =>
    Layer.effect(
      Catalog,
      Effect.gen(function* layerIndex() {
        const data = yield* Data;
        const page = yield* Effect.scope;
        const open = <A>(file: string, decode: (buffer: ArrayBuffer) => A) =>
          Effect.cachedWithTTL(data.index(file, decode), cacheSuccess).pipe(
            Effect.map((index) =>
              Effect.forkIn(index, page, { startImmediately: true }).pipe(
                Effect.flatMap(Fiber.join)
              )
            )
          );
        const jobs = yield* open(JOB_INDEX, decodeJobIndex);
        const { resolve, attach, identify } = postingLookup(data);
        const companies = yield* open(COMPANY_DIRECTORY, decodeDirectory);
        const prepare = Effect.gen(function* prepare() {
          if (started === dataUrl(JOB_INDEX)) {
            const index = yield* jobs;
            index.payFloor();
            index.postedWithin(epochHour(yield* Clock.currentTimeMillis));
            index.places.reached();
            yield* Effect.yieldNow;
            index.companyNameFolded();
            index.titleFolded();
          } else {
            const directory = yield* companies;
            directory.nameFolded();
            directory.descriptionFolded();
          }
        });
        if (started) {
          yield* prepare.pipe(Effect.ignore, Effect.forkScoped);
        }
        return Catalog.of({
          identify,
          companies: (query) =>
            Effect.map(companies, (rows) => searchCompanies(rows, query)),
          jobs: Effect.fnUntraced(function* search(query) {
            const rows = yield* jobs;
            const preferences = query.saved.length + query.hidden.length > 0;
            const filters = preferences
              ? yield* resolve(query, rows.companyIndex())
              : query;
            const found = searchJobs(
              rows,
              filters,
              epochHour(yield* Clock.currentTimeMillis)
            );
            return preferences
              ? { ...found, groups: found.groups.map(attach) }
              : found;
          }),
        });
      })
    );

  static readonly layerFirstPage = Layer.effect(
    Catalog,
    Effect.map(Data, (data) =>
      Catalog.of({
        identify: postingLookup(data).identify,
        companies: () => data.read(FIRST_COMPANIES),
        jobs: () => data.read(FIRST_JOBS),
      })
    )
  );
}
