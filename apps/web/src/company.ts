import { CompanyDetail, JobLinks } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { Data, DataError, staleTime } from "./data.ts";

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
          data.record("companies", slug, CompanyDetail)
    )
  );
}

export class GetLinks extends Query.Service<GetLinks>()("GetLinks", {
  args: { slugs: Schema.Array(Schema.String) },
  error: Schema.Never,
  staleTime,
  success: Schema.Record(Schema.String, Schema.NullOr(JobLinks)),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ slugs }) =>
          Effect.forEach(
            slugs,
            (slug) =>
              data.links(slug).pipe(
                Effect.orElseSucceed(() => null),
                Effect.map((links) => [slug, links] as const)
              ),
            { concurrency: "unbounded" }
          ).pipe(Effect.map(Object.fromEntries))
    )
  );
}

export const nameOf = <E>(
  company: AsyncResult.AsyncResult<CompanyDetail | null, E>,
  otherwise: string
) =>
  (AsyncResult.isSuccess(company) && company.value?.company.name) || otherwise;
