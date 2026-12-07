import { JobDetail } from "@portfolio/core/domain";
import { parseJobKey } from "@portfolio/core/ids";
import { Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Data, DataError, staleTime } from "../../data.ts";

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
