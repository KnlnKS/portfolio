import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { DAY_MILLIS } from "@portfolio/core/domain";
import type { Path } from "effect";
import { Effect, FileSystem, Schema } from "effect";
import { TestClock } from "effect/testing";

import { SourceError } from "../src/http.ts";
import { Store, remembered } from "../src/store.ts";
import { memory } from "./support.ts";

const Counts = Schema.Record(Schema.String, Schema.Int);

const onDisk = Effect.fnUntraced(function* onDisk<A, E>(
  use: (
    store: Store["Service"],
    root: string,
    fs: FileSystem.FileSystem
  ) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>
) {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped();
  const store = yield* Effect.provide(Store, Store.layer(root));
  return yield* use(store, root, fs);
}, Effect.provide(NodeServices.layer));

describe("Store", () => {
  it.effect(
    "partitions only completed reads, retaining reused answers, new postings and pacing",
    () =>
      onDisk(
        Effect.fnUntraced(function* partition(store, root, fs) {
          const kept = "answers/kept.json";
          const other = "postings/gem/other.json";
          const added = "postings/gem/new.json";
          const state = "workday/wd1.json";
          for (const file of [kept, other, state]) {
            yield* store.write(file, { jobs: 1 });
          }
          const reader = Store.layer(root, true);
          yield* Effect.exit(
            Effect.fail("stopped").pipe(Effect.provide(reader))
          );
          expect(yield* fs.exists(`${root}/${other}`)).toBe(true);
          yield* Effect.gen(function* finished() {
            const cache = yield* Store;
            yield* cache.read(kept, Counts);
            yield* cache.write(added, { jobs: 2 });
          }).pipe(Effect.provide(reader));
          expect(yield* fs.exists(`${root}/${other}`)).toBe(false);
          for (const file of [kept, added, state]) {
            expect(yield* fs.exists(`${root}/${file}`)).toBe(true);
          }
        })
      )
  );

  it.effect(
    "starts over from a file it cannot read, or that nobody wrote",
    () =>
      onDisk(
        Effect.fnUntraced(function* unreadable(store, root, fs) {
          yield* store.write("shape.json", { jobs: "three" });
          yield* fs.writeFileString(`${root}/cut.json`, '{"jobs":');
          for (const file of ["shape.json", "cut.json", "never.json"]) {
            expect(yield* store.read(file, Counts)).toBeNull();
          }
        })
      )
  );

  it.effect(
    "replaces a file, in folders that did not exist, without leaving a draft beside it",
    () =>
      onDisk(
        Effect.fnUntraced(function* replaced(store, root, fs) {
          const file = "deep/down/counts.json";
          yield* store.write(file, { jobs: 1 });
          yield* store.write(file, { jobs: 2 });
          expect(yield* fs.readDirectory(`${root}/deep/down`)).toStrictEqual([
            "counts.json",
          ]);
          expect(yield* store.read(file, Counts)).toStrictEqual({ jobs: 2 });
        })
      )
  );
});

const Key = Schema.Literals(["ok-1", "ok-2", "none-1", "none-2", "bad-1"]);

const answerTo = (key: string) => (key.startsWith("ok") ? `${key}.com` : null);

describe("remembered", () => {
  it.effect.prop(
    "looks a key up until it gets an answer, then not again that day",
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
    "looks up again, oldest first, a thirtieth of the answers that are a month old",
    Effect.fnUntraced(function* expiring() {
      const store = memory();
      const keys = Array.from({ length: 60 }, (_, at) => `k${at + 10}`);
      let refuse = false;
      const runOn = Effect.fnUntraced(function* runOn(day: number) {
        yield* TestClock.setTime(day * DAY_MILLIS);
        const asked: string[] = [];
        const known = yield* remembered("pages", keys, Schema.String, (key) =>
          Effect.suspend(() => {
            asked.push(key);
            return refuse
              ? Effect.fail(
                  new SourceError({ cause: "down", status: 503, url: key })
                )
              : Effect.succeed(`${key}@${day}`);
          })
        ).pipe(Effect.provide(store.layer));
        return { asked, known: Object.fromEntries(known) };
      });

      expect((yield* runOn(0)).asked).toStrictEqual(keys);
      expect((yield* runOn(29)).asked).toStrictEqual([]);
      expect((yield* runOn(30)).asked).toStrictEqual(["k10", "k11"]);
      refuse = true;
      const refused = yield* runOn(31);
      expect(refused.asked).toStrictEqual(["k12", "k13"]);
      expect(refused.known).toMatchObject({ k10: "k10@30", k12: "k12@0" });
      refuse = false;
      expect((yield* runOn(32)).asked).toStrictEqual(["k12", "k13"]);
    })
  );
});
