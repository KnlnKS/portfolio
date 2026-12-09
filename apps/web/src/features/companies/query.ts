import { CompanyQuery } from "@portfolio/core/companies";
import { CompanyList } from "@portfolio/core/domain";
import { Effect } from "effect";
import { Query } from "effect/ui";

import { Catalog } from "../../catalog.ts";
import { DataError, staleTime } from "../../data.ts";
import { list } from "../../routes.ts";
import type { CompaniesRoute } from "../../routes.ts";

export class SearchCompanies extends Query.Service<SearchCompanies>()(
  "SearchCompanies",
  {
    args: CompanyQuery.fields,
    error: DataError,
    staleTime,
    success: CompanyList,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(Catalog, ({ companies }) => companies)
  );
}

export const toCompanyQuery = (
  search: (typeof CompaniesRoute.Type)["search"]
): CompanyQuery => ({
  hiring: Boolean(search.hiring),
  investors: list(search.inv),
  page: search.page,
  q: search.q ?? "",
});
