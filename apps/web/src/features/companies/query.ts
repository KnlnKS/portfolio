import { ALL_COMPANIES, CompanyQuery } from "@portfolio/core/companies";
import { COMPANY_SORTS, CompanyList, STATUSES } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Catalog, Without, orWithoutEachFilter } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import { among, list } from "../../routes.ts";
import type { CompaniesRoute } from "../../routes.ts";

export class SearchCompanies extends Query.Service<SearchCompanies>()(
  "SearchCompanies",
  {
    args: CompanyQuery.fields,
    error: DataError,
    staleTime,
    success: Schema.Struct({ ...CompanyList.fields, without: Without }),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(Catalog, ({ companies }) =>
      orWithoutEachFilter(companies, (found) => found.total, ALL_COMPANIES, {
        inv: "investors",
        q: "q",
        status: "status",
      })
    )
  );
}

export const toCompanyQuery = (
  search: (typeof CompaniesRoute.Type)["search"]
): CompanyQuery => ({
  investors: list(search.inv),
  page: search.page,
  q: search.q ?? "",
  sort: among(COMPANY_SORTS, search.sort)[0] ?? ALL_COMPANIES.sort,
  status: among(STATUSES, search.status),
});
