import { decodeDirectory, searchCompanies } from "@portfolio/core/companies";
import type { CompanyQuery } from "@portfolio/core/companies";
import { epochHour } from "@portfolio/core/domain";
import type { CompanyList, JobGroups } from "@portfolio/core/domain";
import { companyOfRequisition } from "@portfolio/core/ids";
import { decodeJobIndex, searchJobs } from "@portfolio/core/jobs";
import type { JobQuery } from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
} from "@portfolio/core/snapshot";
import { Clock, Context, Effect, Equal, Fiber, Layer, Schema } from "effect";

import { cacheSuccess, Data, dataUrl } from "./data.ts";
import type { DataError } from "./data.ts";

export const answerable = <Query>(
  live: boolean,
  query: Query,
  unfiltered: Query
) => (live || Equal.equals(query, unfiltered) ? query : undefined);

export const Without = Schema.Array(
  Schema.Struct({ filter: Schema.String, total: Schema.Int })
);

export const orWithoutEachFilter =
  <Q extends object, A, E, R>(
    search: (query: Q) => Effect.Effect<A, E, R>,
    total: (found: A) => number,
    unfiltered: Q,
    fields: Readonly<Record<string, keyof Q>>
  ) =>
  (query: Q) =>
    Effect.gen(function* alternatives() {
      const found = yield* search(query);
      const without: { filter: string; total: number }[] = [];
      if (total(found) === 0) {
        for (const [filter, field] of Object.entries(fields)) {
          if (Equal.equals(query[field], unfiltered[field])) {
            continue;
          }
          const relaxed = yield* search({
            ...query,
            [field]: unfiltered[field],
          });
          without.push({ filter, total: total(relaxed) });
        }
      }
      return { ...found, without };
    });

const resolvePreferences = (data: Data["Service"]) => {
  const postings = new Map<string, Map<string, string[]>>();
  const keys = (id: string) =>
    postings.get(companyOfRequisition(id))?.get(id) ?? [];
  const load = (slug: string) =>
    data.links(slug).pipe(
      Effect.map((links) =>
        postings.set(
          slug,
          Map.groupBy(
            Object.keys(links ?? {}),
            (key) => links?.[key]?.requisition ?? ""
          )
        )
      ),
      Effect.ignore
    );
  return Effect.fnUntraced(function* resolve(query: JobQuery) {
    const missing = new Set(
      [...query.saved, ...query.hidden]
        .map(companyOfRequisition)
        .filter((slug) => !postings.has(slug))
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
};

export class Catalog extends Context.Service<
  Catalog,
  {
    readonly companies: (
      query: CompanyQuery
    ) => Effect.Effect<CompanyList, DataError>;
    readonly jobs: (query: JobQuery) => Effect.Effect<JobGroups, DataError>;
  }
>()("web/Catalog") {
  static readonly layerIndex = (started: Effect.Effect<string>) =>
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
        const resolve = resolvePreferences(data);
        const companies = yield* open(COMPANY_DIRECTORY, decodeDirectory);
        yield* started.pipe(
          Effect.flatMap((url): Effect.Effect<unknown, DataError> =>
            url === dataUrl(JOB_INDEX) ? jobs : companies
          ),
          Effect.ignore,
          Effect.forkScoped
        );
        return Catalog.of({
          companies: (query) =>
            Effect.map(companies, (rows) => searchCompanies(rows, query)),
          jobs: (query) =>
            Effect.zipWith(
              query.saved.length || query.hidden.length
                ? Effect.zip(jobs, resolve(query), { concurrent: true })
                : Effect.map(jobs, (rows) => [rows, query] as const),
              Clock.currentTimeMillis,
              ([rows, filters], now) =>
                searchJobs(rows, filters, epochHour(now))
            ),
        });
      })
    );

  static readonly layerFirstPage = Layer.effect(
    Catalog,
    Effect.map(Data, (data) =>
      Catalog.of({
        companies: () => data.read(FIRST_COMPANIES),
        jobs: () => data.read(FIRST_JOBS),
      })
    )
  );
}
