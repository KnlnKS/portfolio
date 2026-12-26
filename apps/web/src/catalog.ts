import { decodeDirectory, searchCompanies } from "@portfolio/core/companies";
import type { CompanyQuery } from "@portfolio/core/companies";
import { epochHour } from "@portfolio/core/domain";
import type { CompanyList, JobGroups } from "@portfolio/core/domain";
import { decodeJobIndex, searchJobs } from "@portfolio/core/jobs";
import type { JobQuery } from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
} from "@portfolio/core/snapshot";
import { Clock, Context, Duration, Effect, Equal, Exit, Layer } from "effect";

import { Data } from "./data.ts";
import type { DataError } from "./data.ts";

export const answerable = <Query>(
  live: boolean,
  query: Query,
  unfiltered: Query
) => (live || Equal.equals(query, unfiltered) ? query : undefined);

export class Catalog extends Context.Service<
  Catalog,
  {
    readonly companies: (
      query: CompanyQuery
    ) => Effect.Effect<CompanyList, DataError>;
    readonly jobs: (query: JobQuery) => Effect.Effect<JobGroups, DataError>;
  }
>()("web/Catalog") {
  static readonly layerIndex = (touched: Effect.Effect<"companies" | "jobs">) =>
    Layer.effect(
      Catalog,
      Effect.gen(function* layerIndex() {
        const data = yield* Data;
        const open = <A>(file: string, decode: (buffer: ArrayBuffer) => A) =>
          Effect.cachedWithTTL(
            Effect.map(data.unzipped(file), decode),
            (exit) => (Exit.isSuccess(exit) ? Duration.infinity : Duration.zero)
          );
        const jobs = yield* open(JOB_INDEX, decodeJobIndex);
        const companies = yield* open(COMPANY_DIRECTORY, decodeDirectory);
        yield* touched.pipe(
          Effect.flatMap((list): Effect.Effect<unknown, DataError> =>
            list === "jobs" ? jobs : companies
          ),
          Effect.ignore,
          Effect.forkScoped
        );
        return Catalog.of({
          companies: (query) =>
            Effect.map(companies, (rows) => searchCompanies(rows, query)),
          jobs: (query) =>
            Effect.zipWith(jobs, Clock.currentTimeMillis, (rows, now) =>
              searchJobs(rows, query, epochHour(now))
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
