import { Overview } from "@portfolio/core/jobs";
import { OVERVIEW } from "@portfolio/core/snapshot";
import { Effect } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { Data, DataError, staleTime } from "./data.ts";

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

export const listedIn = <A, E>(
  overview: AsyncResult.AsyncResult<Overview, E>,
  list: (loaded: Overview) => readonly A[]
) => (AsyncResult.isSuccess(overview) ? list(overview.value) : []);
