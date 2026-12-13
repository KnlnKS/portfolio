import {
  FUNCTIONS,
  JobGroups,
  LEVELS,
  SORTS,
  STATUSES,
  WORKPLACES,
} from "@portfolio/core/domain";
import { JobQuery } from "@portfolio/core/jobs";
import { Effect, Struct } from "effect";
import { Query } from "effect/ui";

import { Catalog } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import { Prefs } from "../../prefs.ts";
import { among, investorsIn, list } from "../../routes.ts";
import type { JobsRoute } from "../../routes.ts";

export class SearchJobs extends Query.Service<SearchJobs>()("SearchJobs", {
  args: JobQuery.fields,
  error: DataError,
  staleTime,
  success: JobGroups,
}) {
  static readonly layer = this.toLayer(Effect.map(Catalog, ({ jobs }) => jobs));
}

const PREF_LISTS = Struct.keys(Prefs.fields);

const int = (value?: string) => Math.trunc(Number(value)) || 0;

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
  shown: JobQuery["shown"] = {}
): JobQuery => {
  const [only] = among(PREF_LISTS, search.only);
  return {
    company: search.company ?? "",
    days: int(search.days),
    fn: among(FUNCTIONS, search.fn),
    hide: only === "hidden" ? [] : prefs.hidden,
    ...investorsIn(search.inv),
    level: among(LEVELS, search.level),
    minSalary: int(search.pay),
    only: only ? prefs[only] : null,
    page: search.page,
    places: list(search.loc),
    q: search.q ?? "",
    shown,
    sort: sorting(search).sort,
    status: among(STATUSES, search.status),
    workplace: among(WORKPLACES, search.wp),
  };
};
