import { CompanyQuery } from "@portfolio/core/companies";
import {
  CompanyDetail,
  CompanyRow,
  JobDetail,
  JobRow,
  paged,
} from "@portfolio/core/domain";
import {
  hash32,
  parseJobKey,
  shardPath,
  shardRecord,
} from "@portfolio/core/ids";
import { JobQuery, Overview } from "@portfolio/core/jobs";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Catalog } from "./catalog.ts";
import { Data, DataError } from "./data.ts";

// The snapshot only changes when the site is redeployed.
const staleTime = "1 hour";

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
    Effect.map(Data, (data) => () => data.json("overview.json", Overview))
  );
}

// A record that is missing, or whose shard is, reads as "no longer listed".
const record = <A>(
  data: Data["Service"],
  kind: "companies" | "jobs",
  id: number,
  key: string,
  schema: Schema.Codec<A, unknown>
) =>
  data.unzipped(shardPath(kind, id)).pipe(
    Effect.flatMap((shard) =>
      Schema.decodeEffect(Schema.fromJsonString(schema))(
        shardRecord(new TextDecoder().decode(shard), key) ?? ""
      )
    ),
    Effect.orElseSucceed(() => null)
  );

export class GetJob extends Query.Service<GetJob>()("GetJob", {
  args: { key: Schema.String },
  staleTime,
  success: Schema.NullOr(JobDetail),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ key }) =>
          record(data, "jobs", parseJobKey(key).id, key, JobDetail)
    )
  );
}

export class GetCompany extends Query.Service<GetCompany>()("GetCompany", {
  args: { slug: Schema.String },
  staleTime,
  success: Schema.NullOr(CompanyDetail),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ slug }) =>
          record(data, "companies", hash32(slug), slug, CompanyDetail)
    )
  );
}
