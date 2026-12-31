import { JobQuery, PREF_LISTS } from "@portfolio/core/jobs";
import { Effect, Schema, Struct } from "effect";
import { Command } from "effect/ui";

const KEY = "portfolio:prefs:2";

export const Prefs = Schema.Struct(Struct.pick(JobQuery.fields, PREF_LISTS));
export type Prefs = typeof Prefs.Type;

export const NO_PREFS: Prefs = { hidden: [], saved: [] };

const Stored = Schema.fromJsonString(Prefs);

export class LoadPrefs extends Command.Service<LoadPrefs>()("LoadPrefs", {
  args: {},
  success: Prefs,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed(() =>
      Effect.try(() => localStorage.getItem(KEY) ?? "").pipe(
        Effect.flatMap(Schema.decodeEffect(Stored)),
        Effect.orElseSucceed(() => NO_PREFS)
      )
    )
  );
}

export class StorePrefs extends Command.Service<StorePrefs>()("StorePrefs", {
  args: Prefs.fields,
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.succeed((prefs: Prefs) =>
      Schema.encodeEffect(Stored)(prefs).pipe(
        Effect.flatMap((text) =>
          Effect.try(() => {
            localStorage.setItem(KEY, text);
          })
        ),
        Effect.ignore
      )
    )
  );
}
