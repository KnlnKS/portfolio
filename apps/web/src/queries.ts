import { CompanyQuery } from "@portfolio/core/companies";
import {
  CompanyDetail,
  CompanyRow,
  JobDetail,
  JobRow,
  paged,
} from "@portfolio/core/domain";
import { hash32, parseJobKey } from "@portfolio/core/ids";
import { JobQuery, Overview } from "@portfolio/core/jobs";
import { OVERVIEW } from "@portfolio/core/snapshot";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Catalog } from "./catalog.ts";
import { Data, DataError, staleTime } from "./data.ts";

export class SearchJobs extends Query.Service<SearchJobs>()("SearchJobs", {
  args: JobQuery.fields,
  error: DataError,
  staleTime,
  success: paged(JobRow),
}) {
  static readonly layer = this.toLayer(Effect.map(Catalog, ({ jobs }) => jobs));
}

export class SearchCompanies extends Query.Service<SearchCompanies>()(
  "SearchCompanies",
  {
    args: CompanyQuery.fields,
    error: DataError,
    staleTime,
    success: paged(CompanyRow),
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(Catalog, ({ companies }) => companies)
  );
}

export class GetOverview extends Query.Service<GetOverview>()("GetOverview", {
  args: {},
  error: DataError,
  staleTime,
  success: Overview,
}) {
  static readonly layer = this.toLayer(
    Effect.map(Data, (data) => () => data.read(OVERVIEW))
  );
}

export class GetJob extends Query.Service<GetJob>()("GetJob", {
  args: { key: Schema.String },
  error: DataError,
  staleTime,
  success: Schema.NullOr(JobDetail),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ key }) =>
          data.record("jobs", parseJobKey(key).id, key, JobDetail)
    )
  );
}

export class GetCompany extends Query.Service<GetCompany>()("GetCompany", {
  args: { slug: Schema.String },
  error: DataError,
  staleTime,
  success: Schema.NullOr(CompanyDetail),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ slug }) =>
          data.record("companies", hash32(slug), slug, CompanyDetail)
    )
  );
}
