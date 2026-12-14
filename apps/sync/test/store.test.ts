import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { DAY_MILLIS } from "@portfolio/core/domain";
import { Effect, FileSystem, Schema } from "effect";
import { TestClock } from "effect/testing";

import { SourceError } from "../src/http.ts";
import { Store, remembered } from "../src/store.ts";
import { memory } from "./support.ts";

const Counts = Schema.Record(Schema.String, Schema.Int);

const onDisk = <A, E>(
  use: (
    store: Store["Service"],
    root: string,
    fs: FileSystem.FileSystem
  ) => Effect.Effect<A, E>
) =>
  Effect.gen(function* inFolder() {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    const store = yield* Effect.provide(Store, Store.layer(root));
    return yield* use(store, root, fs);
  }).pipe(Effect.provide(NodeServices.layer));

describe("Store", () => {
  it.effect("reads back what it wrote into folders that did not exist", () =>
    onDisk(
      Effect.fnUntraced(function* roundTrip(store) {
        yield* store.write("deep/down/counts.json", { jobs: 3 });
        expect(
          yield* store.read("deep/down/counts.json", Counts)
        ).toStrictEqual({ jobs: 3 });
      })
    )
  );

  it.effect("has nothing for a file nobody wrote", () =>
    onDisk(
      Effect.fnUntraced(function* missing(store) {
        expect(yield* store.read("counts.json", Counts)).toBeNull();
      })
    )
  );

  it.effect("starts over from a file it can no longer read", () =>
    onDisk(
      Effect.fnUntraced(function* unreadable(store, root, fs) {
        yield* store.write("shape.json", { jobs: "three" });
        yield* fs.writeFileString(`${root}/cut.json`, '{"jobs":');
        expect(yield* store.read("shape.json", Counts)).toBeNull();
        expect(yield* store.read("cut.json", Counts)).toBeNull();
      })
    )
  );

  it.effect("replaces a file without leaving a draft beside it", () =>
    onDisk(
      Effect.fnUntraced(function* replaced(store, root, fs) {
        yield* store.write("counts.json", { jobs: 1 });
        yield* store.write("counts.json", { jobs: 2 });
        expect(yield* fs.readDirectory(root)).toStrictEqual(["counts.json"]);
        expect(yield* store.read("counts.json", Counts)).toStrictEqual({
          jobs: 2,
        });
      })
    )
  );
});

const Key = Schema.Literals(["ok-1", "ok-2", "none-1", "none-2", "bad-1"]);

const answerTo = (key: string) => (key.startsWith("ok") ? `${key}.com` : null);

describe("remembered", () => {
  it.effect.prop(
    "looks a key up until it gets an answer, then never again",
    { batches: Schema.Array(Schema.Array(Key)) },
    Effect.fnUntraced(function* lookups({ batches }) {
      const store = memory();
      const answers = new Map<string, string | null>();
      for (const batch of batches) {
        const keys = [...new Set(batch)];
        const unknown = keys.filter((key) => !answers.has(key));
        const answered = unknown.filter((key) => !key.startsWith("bad"));
        const asked: string[] = [];
        const writes = store.written.length;

        const known = yield* remembered("sites", keys, Schema.String, (key) =>
          Effect.suspend(() => {
            asked.push(key);
            return key.startsWith("bad")
              ? Effect.fail(
                  new SourceError({ cause: "down", status: 503, url: key })
                )
              : Effect.succeed(answerTo(key) ?? undefined);
          })
        ).pipe(Effect.provide(store.layer));

        for (const key of answered) {
          answers.set(key, answerTo(key));
        }
        expect(asked).toStrictEqual(unknown);
        expect(known).toStrictEqual(answers);
        expect(store.written.length - writes).toBe(Number(answered.length > 0));
      }
    })
  );

  it.effect(
    "looks up again, oldest first, a share of the answers older than it keeps them",
    Effect.fnUntraced(function* expiring() {
      const store = memory();
      const keys = ["a", "b", "c", "d", "e", "f"];
      let refuse = false;
      const runOn = Effect.fnUntraced(function* runOn(day: number) {
        yield* TestClock.setTime(day * DAY_MILLIS);
        const asked: string[] = [];
        const known = yield* remembered(
          "pages",
          keys,
          Schema.String,
          (key) =>
            Effect.suspend(() => {
              asked.push(key);
              return refuse
                ? Effect.fail(
                    new SourceError({ cause: "down", status: 503, url: key })
                  )
                : Effect.succeed(`${key}@${day}`);
            }),
          { keepFor: 3 }
        ).pipe(Effect.provide(store.layer));
        return { asked, known: Object.fromEntries(known) };
      });

      expect((yield* runOn(0)).asked).toStrictEqual(keys);
      expect((yield* runOn(2)).asked).toStrictEqual([]);
      expect((yield* runOn(3)).asked).toStrictEqual(["a", "b"]);
      expect((yield* runOn(4)).asked).toStrictEqual(["c", "d"]);
      refuse = true;
      const refused = yield* runOn(5);
      expect(refused.asked).toStrictEqual(["e", "f"]);
      expect(refused.known).toMatchObject({ a: "a@3", e: "e@0", f: "f@0" });
      refuse = false;
      expect((yield* runOn(6)).asked).toStrictEqual(["e", "f"]);
    })
  );
});
