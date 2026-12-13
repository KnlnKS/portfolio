import { JobDetail, epochHour, hoursSince } from "@portfolio/core/domain";
import { parseJobKey } from "@portfolio/core/ids";
import { Clock, Effect, Schema } from "effect";
import { Query } from "effect/ui";

import { Data, DataError, staleTime } from "../../data.ts";

export class GetJob extends Query.Service<GetJob>()("GetJob", {
  args: { key: Schema.String },
  error: DataError,
  staleTime,
  success: Schema.NullOr(
    Schema.Struct({ ...JobDetail.fields, age: Schema.NullOr(Schema.Int) })
  ),
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Data,
      (data) =>
        ({ key }) =>
          Effect.zipWith(
            data.record("jobs", parseJobKey(key).id, key, JobDetail),
            Clock.currentTimeMillis,
            (job, now) =>
              job && {
                ...job,
                age: hoursSince(job.postedHour, epochHour(now)),
              }
          )
    )
  );
}
