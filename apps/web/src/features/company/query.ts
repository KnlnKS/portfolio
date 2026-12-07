import { CompanyDetail } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Data, DataError, staleTime } from "../../data.ts";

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
