import { epochDay } from "@portfolio/core/domain";
import {
  Context,
  DateTime,
  Effect,
  Exit,
  FileSystem,
  Layer,
  Path,
  Schema,
  Semaphore,
} from "effect";

import type { SourceError } from "./http.ts";

const CACHED_BOARD = /^(?:answers|postings|remembered)\/.+\.json$/u;

const partitionCache = Effect.fnUntraced(function* partitionCache(
  root: string,
  used: ReadonlySet<string>
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* fs.readDirectory(root, { recursive: true });
  yield* Effect.forEach(
    files.filter((file) => CACHED_BOARD.test(file) && !used.has(file)),
    (file) => fs.remove(path.join(root, file)),
    { concurrency: 32, discard: true }
  );
}, Effect.orDie);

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
  static readonly layer = (root: string, partition = false) =>
    Layer.effect(
      Store,
      Effect.gen(function* layer() {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const writing = yield* Semaphore.make(1);
        const used = partition ? new Set<string>() : undefined;
        if (used) {
          yield* Effect.addFinalizer((exit) =>
            Exit.isSuccess(exit) ? partitionCache(root, used) : Effect.void
          );
        }
        const fileOf = (file: string) => {
          used?.add(file);
          return path.join(root, file);
        };
        return Store.of({
          read: (file, schema) =>
            fs.readFileString(fileOf(file)).pipe(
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
          write: Effect.fnUntraced(
            function* write(file, value) {
              const target = fileOf(file);
              const draft = `${target}.tmp`;
              yield* fs.makeDirectory(path.dirname(target), {
                recursive: true,
              });
              yield* fs.writeFileString(draft, JSON.stringify(value));
              yield* fs.rename(draft, target);
            },
            writing.withPermits(1),
            Effect.orDie
          ),
        });
      })
    );
}

const LOOKUPS_AT_ONCE = 6;
const REREAD_AFTER_DAYS = 30;

export const remembered = Effect.fn("remembered")(function* remembered<A, R>(
  name: string,
  keys: readonly string[],
  schema: Schema.Codec<A, unknown>,
  lookup: (key: string) => Effect.Effect<A | undefined, SourceError, R>,
  concurrency = LOOKUPS_AT_ONCE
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
    .filter((key) => today - readOn(key) >= REREAD_AFTER_DAYS)
    .toSorted((a, b) => readOn(a) - readOn(b) || a.localeCompare(b))
    .slice(0, Math.ceil(keys.length / REREAD_AFTER_DAYS));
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
