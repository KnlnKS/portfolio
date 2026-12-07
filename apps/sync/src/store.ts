import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
} from "effect";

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
        const writing = yield* Semaphore.make(1);
        return Store.of({
          read: (file, schema) =>
            fs.readFileString(path.join(root, file)).pipe(
              Effect.flatMap((text) =>
                Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
                  Effect.tapError((issue) =>
                    Effect.logWarning(
                      `${file} is unreadable; starting over`,
                      issue
                    )
                  )
                )
              ),
              Effect.orElseSucceed(() => null)
            ),
          write: (file, value) => {
            const target = path.join(root, file);
            const draft = `${target}.tmp`;
            return fs
              .makeDirectory(path.dirname(target), { recursive: true })
              .pipe(
                Effect.andThen(
                  fs.writeFileString(draft, JSON.stringify(value))
                ),
                Effect.andThen(fs.rename(draft, target)),
                writing.withPermits(1),
                Effect.orDie
              );
          },
        });
      })
    );
}

const LOOKUPS_AT_ONCE = 6;

/**
 * Answers that cost one request per key and rarely change, such as a
 * company's website on an investor's detail page. Each key is looked up once;
 * a lookup that fails is simply tried again on the next run.
 */
export const remembered = Effect.fn("remembered")(function* remembered<A, R>(
  name: string,
  keys: readonly string[],
  schema: Schema.Codec<A, unknown>,
  lookup: (key: string) => Effect.Effect<A | undefined, SourceError, R>
) {
  const store = yield* Store;
  const file = `remembered/${name}.json`;
  const known = new Map(
    Object.entries(
      (yield* store.read(
        file,
        Schema.Record(Schema.String, Schema.NullOr(schema))
      )) ?? {}
    )
  );
  const looked = yield* Effect.forEach(
    keys.filter((key) => !known.has(key)),
    (key) =>
      lookup(key).pipe(
        Effect.map((value) => [[key, value ?? null] as const]),
        Effect.orElseSucceed(() => [])
      ),
    { concurrency: LOOKUPS_AT_ONCE }
  );
  const fresh = looked.flat();
  if (fresh.length === 0) {
    return known;
  }
  const all = new Map([...known, ...fresh]);
  yield* store.write(file, Object.fromEntries(all));
  return all;
});
