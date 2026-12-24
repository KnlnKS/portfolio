import { CompanyDetail } from "@portfolio/core/domain";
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
          data.record(slug, CompanyDetail)
    )
  );
}

export const nameOf = <E>(
  company: AsyncResult.AsyncResult<CompanyDetail | null, E>,
  otherwise: string
) =>
  (AsyncResult.isSuccess(company) && company.value?.company.name) || otherwise;
