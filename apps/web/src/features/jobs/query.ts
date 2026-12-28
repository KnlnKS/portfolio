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
import { ALL_JOBS, JobQuery } from "@portfolio/core/jobs";
import { Effect, Schema, Struct } from "effect";
import { Query } from "effect/ui";

import { Catalog, Without, orWithoutEachFilter } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import { Prefs } from "../../prefs.ts";
import { among, list } from "../../routes.ts";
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

export const PREF_LISTS = Struct.keys(Prefs.fields);

const stepOf = <A extends number>(steps: readonly A[], value?: string) =>
  steps.find((step) => `${step}` === value) ?? 0;

type JobSearch = (typeof JobsRoute.Type)["search"];

const WORDED = { fallback: "relevance", orders: SORTS } as const;
const WORDLESS = {
  fallback: "newest",
  orders: SORTS.filter((order) => order !== "relevance"),
} as const;

export const sorting = (search: JobSearch) => {
  const { fallback, orders } = search.q ? WORDED : WORDLESS;
  return {
    fallback,
    orders,
    sort: among(orders, search.sort)[0] ?? fallback,
  };
};

export const toJobQuery = (
  search: JobSearch,
  prefs: Prefs,
  shown: JobQuery["shown"] = {},
  held: readonly string[] = []
): JobQuery => {
  const [only] = among(PREF_LISTS, search.only);
  return {
    company: search.company ?? "",
    days: stepOf(POSTED_DAYS, search.days),
    fn: among(FUNCTIONS, search.fn),
    hide:
      only === "hidden"
        ? []
        : prefs.hidden.filter((key) => !held.includes(key)),
    investors: list(search.inv),
    level: among(LEVELS, search.level),
    minSalary: stepOf(PAY_FLOORS, search.pay),
    only: only ? [...new Set([...prefs[only], ...held])] : null,
    page: search.page,
    places: list(search.loc),
    q: search.q ?? "",
    shown,
    sort: sorting(search).sort,
    status: among(STATUSES, search.status),
    workplace: among(WORKPLACES, search.wp),
  };
};
