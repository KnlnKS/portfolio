import {
  FUNCTIONS,
  JobGroups,
  LEVELS,
  PAY_FLOORS,
  POSTED_DAYS,
  SORTS,
  STATUSES,
  WORKPLACES,
} from "@portfolio/core/domain";
import { ALL_JOBS, JobQuery, PREF_LISTS } from "@portfolio/core/jobs";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Catalog, Without, orWithoutEachFilter } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import type { Prefs } from "../../prefs.ts";
import { among, list, sorting } from "../../routes.ts";
import type { JobsRoute } from "../../routes.ts";

export class SearchJobs extends Query.Service<SearchJobs>()("SearchJobs", {
  args: JobQuery.fields,
  error: DataError,
  staleTime,
  success: Schema.Struct({ ...JobGroups.fields, without: Without }),
}) {
  static readonly layer = this.toLayer(
    Effect.map(Catalog, ({ jobs }) =>
      orWithoutEachFilter(jobs, (found) => found.jobs, ALL_JOBS, {
        inv: "investors",
        q: "q",
        status: "status",
        company: "company",
        days: "days",
        fn: "fn",
        level: "level",
        loc: "places",
        only: "only",
        pay: "minSalary",
        wp: "workplace",
      })
    )
  );
}

const stepOf = <A extends number>(steps: readonly A[], value?: string) =>
  steps.find((step) => `${step}` === value) ?? 0;

type JobSearch = (typeof JobsRoute.Type)["search"];

export const toJobQuery = (
  search: JobSearch,
  prefs: Prefs,
  shown: JobQuery["shown"] = {},
  held: readonly string[] = []
): JobQuery => ({
  company: search.company ?? "",
  days: stepOf(POSTED_DAYS, search.days),
  fn: among(FUNCTIONS, search.fn),
  held,
  ...prefs,
  investors: list(search.inv),
  level: among(LEVELS, search.level),
  minSalary: stepOf(PAY_FLOORS, search.pay),
  only: among(PREF_LISTS, search.only)[0] ?? null,
  page: search.page,
  places: list(search.loc),
  q: search.q ?? "",
  shown,
  sort: sorting(SORTS, search).sort,
  status: among(STATUSES, search.status),
  workplace: among(WORKPLACES, search.wp),
});
