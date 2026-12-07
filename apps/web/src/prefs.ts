import { Effect, Option, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";

const KEY = "portfolio:prefs";

/** Job keys the visitor starred or hid. They never leave the browser. */
export const Prefs = Schema.Struct({
  hidden: Schema.Array(Schema.String),
  saved: Schema.Array(Schema.String),
});
export type Prefs = typeof Prefs.Type;

export const NO_PREFS: Prefs = { hidden: [], saved: [] };

/** What a page tells the root when the visitor stars or hides a job. */
export const PrefsEvent = UiSchema.TaggedEnum({
  ClearedHidden: {},
  ToggledHidden: { key: Schema.String },
  ToggledSaved: { key: Schema.String },
});

const Stored = Schema.fromJsonString(Prefs);

export class LoadPrefs extends Command.Service<LoadPrefs>()("LoadPrefs", {
  args: {},
  success: Prefs,
}) {
  // Storage can be blocked outright; the site then just forgets.
  static readonly layer = this.toLayer(
    Effect.succeed(() =>
      Effect.try(() => localStorage.getItem(KEY) ?? "").pipe(
        Effect.map(Schema.decodeOption(Stored)),
        Effect.map(Option.getOrElse(() => NO_PREFS)),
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
