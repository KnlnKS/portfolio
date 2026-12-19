import { epochDay } from "@portfolio/core/domain";
import {
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
} from "effect";

import type { SourceError } from "./http.ts";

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

export const remembered = Effect.fn("remembered")(function* remembered<A, R>(
  name: string,
  keys: readonly string[],
  schema: Schema.Codec<A, unknown>,
  lookup: (key: string) => Effect.Effect<A | undefined, SourceError, R>,
  {
    concurrency = LOOKUPS_AT_ONCE,
    keepFor = Infinity,
  }: { readonly concurrency?: number; readonly keepFor?: number } = {}
) {
  const store = yield* Store;
  const today = epochDay(DateTime.toEpochMillis(yield* DateTime.now));
  const file = `remembered/${name}.json`;
  const Known = Schema.Record(
    Schema.String,
    Schema.Struct({ read: Schema.Int, value: Schema.NullOr(schema) })
  );
  const known = new Map(Object.entries((yield* store.read(file, Known)) ?? {}));
  const readOn = (key: string) => known.get(key)?.read ?? today;
  const stale = keys
    .filter((key) => today - readOn(key) >= keepFor)
    .toSorted((a, b) => readOn(a) - readOn(b) || a.localeCompare(b))
    .slice(0, Math.ceil(keys.length / keepFor));
  const unknown = [...keys.filter((key) => !known.has(key)), ...stale];
  const looked = yield* Effect.forEach(
    unknown,
    (key) =>
      lookup(key).pipe(
        Effect.map((value) => [
          [key, { read: today, value: value ?? null }] as const,
        ]),
        Effect.orElseSucceed(() => [])
      ),
    { concurrency }
  );
  const fresh = looked.flat();
  if (fresh.length < unknown.length) {
    yield* Effect.logWarning(
      `${unknown.length - fresh.length} of ${unknown.length} ${name} lookups got no answer; looking them up again next run`
    );
  }
  const all = new Map([...known, ...fresh]);
  if (fresh.length > 0) {
    yield* store.write(
      file,
      yield* Schema.encodeEffect(Known)(Object.fromEntries(all)).pipe(
        Effect.orDie
      )
    );
  }
  return new Map(Array.from(all, ([key, { value }]) => [key, value]));
});
