import { epochHour } from "@portfolio/core/domain";
import { Clock, Effect, Layer, Schema } from "effect";
import { Command, Query } from "effect/ui";

export class CurrentHour extends Query.Service<CurrentHour>()("CurrentHour", {
  staleTime: 0,
  success: Schema.Int,
}) {
  static readonly layer = this.toLayer(() =>
    Effect.map(Clock.currentTimeMillis, epochHour)
  );
}

export class RereadHour extends Command.Service<RereadHour>()("RereadHour", {
  args: {},
  invalidates: () => [CurrentHour],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

export const hourLayer = Layer.merge(CurrentHour.layer, RereadHour.layer);
