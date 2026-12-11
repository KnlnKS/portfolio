import {
  FUNCTIONS,
  JobGroups,
  LEVELS,
  SORTS,
  STATUSES,
  WORKPLACES,
} from "@portfolio/core/domain";
import { JobQuery } from "@portfolio/core/jobs";
import { Effect } from "effect";
import { Query } from "effect/ui";

import { Catalog } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import type { Prefs } from "../../prefs.ts";
import { list } from "../../routes.ts";
import type { JobsRoute } from "../../routes.ts";

export class SearchJobs extends Query.Service<SearchJobs>()("SearchJobs", {
  args: JobQuery.fields,
  error: DataError,
  staleTime,
  success: JobGroups,
}) {
  static readonly layer = this.toLayer(Effect.map(Catalog, ({ jobs }) => jobs));
}

const among = <A extends string>(values: readonly A[], value?: string) =>
  values.filter((known) => list(value).includes(known));

const int = (value?: string) => Math.trunc(Number(value)) || 0;

export const toJobQuery = (
  search: (typeof JobsRoute.Type)["search"],
  prefs: Prefs,
  shown: JobQuery["shown"] = {}
): JobQuery => ({
  company: search.company ?? "",
  days: int(search.days),
  fn: among(FUNCTIONS, search.fn),
  hide: prefs.hidden,
  investors: list(search.inv),
  level: among(LEVELS, search.level),
  minSalary: int(search.pay),
  only: search.saved ? prefs.saved : null,
  page: search.page,
  places: list(search.loc),
  q: search.q ?? "",
  shown,
  sort: among(SORTS, search.sort)[0] ?? (search.q ? "relevance" : "newest"),
  status: among(STATUSES, search.status),
  workplace: among(WORKPLACES, search.wp),
});
