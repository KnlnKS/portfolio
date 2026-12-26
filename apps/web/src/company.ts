import { CompanyDetail, JobLinks } from "@portfolio/core/domain";
import { Effect, Schedule, Schema } from "effect";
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

const RETRY_AFTER = Schedule.exponential("300 millis");

export class GetLinks extends Query.Service<GetLinks>()("GetLinks", {
  args: { slug: Schema.String },
  error: DataError,
  staleTime,
  success: Schema.NullOr(JobLinks),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ slug }) =>
          data
            .record("links", slug, JobLinks)
            .pipe(Effect.retry({ schedule: RETRY_AFTER, times: 2 }))
    )
  );
}

export const nameOf = <E>(
  company: AsyncResult.AsyncResult<CompanyDetail | null, E>,
  otherwise: string
) =>
  (AsyncResult.isSuccess(company) && company.value?.company.name) || otherwise;
