import { Context, Effect, FileSystem, Layer, Path, Schema } from "effect";

import type { SourceError } from "./http.ts";

/** JSON files kept between runs. A missing or unreadable file is just empty. */
export class Store extends Context.Service<
  Store,
  {
    readonly read: <A>(
      file: string,
      schema: Schema.Codec<A, unknown>
    ) => Effect.Effect<A | null>;
    readonly write: (file: string, value: unknown) => Effect.Effect<void>;
  }
>()("sync/Store") {
  static readonly layer = (root: string) =>
    Layer.effect(
      Store,
      Effect.gen(function* layer() {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        return Store.of({
          read: (file, schema) =>
            fs.readFileString(path.join(root, file)).pipe(
              Effect.flatMap(
                Schema.decodeEffect(Schema.fromJsonString(schema))
              ),
              Effect.orElseSucceed(() => null)
            ),
          write: (file, value) =>
            fs
              .makeDirectory(path.dirname(path.join(root, file)), {
                recursive: true,
              })
              .pipe(
                Effect.andThen(
                  fs.writeFileString(
                    path.join(root, file),
                    JSON.stringify(value)
                  )
                ),
                Effect.orDie
              ),
        });
      })
    );
}

const Remembered = Schema.Record(Schema.String, Schema.NullOr(Schema.String));

/**
 * Answers that cost one request per key and rarely change, such as a
 * company's website on an investor's detail page. Each key is looked up once;
 * a lookup that fails is simply tried again on the next run.
 */
export const remembered = Effect.fn("remembered")(function* remembered<R>(
  name: string,
  keys: readonly string[],
  lookup: (key: string) => Effect.Effect<string | undefined, SourceError, R>
) {
  const store = yield* Store;
  const file = `remembered/${name}.json`;
  const known = (yield* store.read(file, Remembered)) ?? {};
  const fresh = yield* Effect.forEach(
    keys.filter((key) => !(key in known)),
    (key) =>
      lookup(key).pipe(
        Effect.map((value) => [[key, value ?? null] as const]),
        Effect.orElseSucceed(() => [])
      ),
    { concurrency: 6 }
  );
  const all = { ...known, ...Object.fromEntries(fresh.flat()) };
  if (fresh.length > 0) {
    yield* store.write(file, all);
  }
  return all;
});
