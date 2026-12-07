import { decodeDirectory, searchCompanies } from "@portfolio/core/companies";
import type { CompanyQuery } from "@portfolio/core/companies";
import { epochDay } from "@portfolio/core/domain";
import type { CompanyRow, JobRow, Page } from "@portfolio/core/domain";
import { decodeJobIndex, searchJobs } from "@portfolio/core/jobs";
import type { JobQuery } from "@portfolio/core/jobs";
import {
  COMPANY_DIRECTORY,
  FIRST_COMPANIES,
  FIRST_JOBS,
  JOB_INDEX,
} from "@portfolio/core/snapshot";
import { Clock, Context, Effect, Equal, Layer } from "effect";

import { Data } from "./data.ts";
import type { DataError } from "./data.ts";

/**
 * Until a page is live in the browser its catalog holds only the unfiltered
 * first page, so any other query waits rather than being asked.
 */
export const answerable = <Query>(
  live: boolean,
  query: Query,
  unfiltered: Query
) => (live || Equal.equals(query, unfiltered) ? query : undefined);

/** Search over the snapshot. */
export class Catalog extends Context.Service<
  Catalog,
  {
    readonly companies: (
      query: CompanyQuery
    ) => Effect.Effect<Page<CompanyRow>, DataError>;
    readonly jobs: (query: JobQuery) => Effect.Effect<Page<JobRow>, DataError>;
  }
>()("web/Catalog") {
  /** The browser downloads each index once, then answers every query itself. */
  static readonly layerIndex = Layer.effect(
    Catalog,
    Effect.gen(function* layerIndex() {
      const data = yield* Data;
      const open = <A>(file: string, decode: (buffer: ArrayBuffer) => A) =>
        Effect.cached(Effect.map(data.unzipped(file), decode));
      const index = yield* open(JOB_INDEX, decodeJobIndex);
      const directory = yield* open(COMPANY_DIRECTORY, decodeDirectory);
      return Catalog.of({
        companies: (query) =>
          Effect.map(directory, (rows) => searchCompanies(rows, query)),
        jobs: (query) =>
          Effect.zipWith(index, Clock.currentTimeMillis, (rows, now) =>
            searchJobs(rows, query, epochDay(now))
          ),
      });
    })
  );

  /**
   * The server never opens an index: it renders only the unfiltered first
   * page, which the sync already worked out. Pages ask for anything else
   * once they are running in the browser.
   */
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
