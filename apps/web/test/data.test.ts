import { describe, expect, it } from "@effect/vitest";
import { shardLine } from "@portfolio/core/ids";
import { gzip } from "@portfolio/core/snapshot";
import { Effect, Schema } from "effect";

import { Data } from "../src/data.ts";
import { site } from "./support.ts";

const Pet = Schema.Struct({ name: Schema.String });
const PETS = { path: "pets.json", schema: Pet };
const SHARD = "jobs/0001.bin";

const zipped = (text: string) => gzip(new TextEncoder().encode(text));

const pet = (files: Readonly<Record<string, BodyInit>>, key: string) =>
  Effect.flatMap(Data, (data) => data.record("jobs", 8193, key, Pet)).pipe(
    Effect.provide(site(files).layer)
  );

describe("Data.read", () => {
  it.effect("reads a snapshot file from the site it was given", () =>
    Effect.gen(function* read() {
      const served = site({ "pets.json": '{"name":"Rex"}' });
      const data = yield* Effect.provide(Data, served.layer);
      expect(yield* data.read(PETS)).toStrictEqual({ name: "Rex" });
      expect(served.asked).toStrictEqual(["pets.json"]);
    })
  );

  it.effect("fails naming the file that is missing or malformed", () =>
    Effect.gen(function* unreadable() {
      const failures = yield* Effect.forEach(
        [{}, { "pets.json": '{"name":' }, { "pets.json": '{"name":1}' }],
        (files) =>
          Effect.flatMap(Data, (data) => Effect.flip(data.read(PETS))).pipe(
            Effect.provide(site(files).layer)
          )
      );
      expect(failures.map(({ _tag, path }) => [_tag, path])).toStrictEqual(
        failures.map(() => ["DataError", "pets.json"])
      );
    })
  );
});

describe("Data.record", () => {
  it.effect("finds a record in the shard its id falls in", () =>
    Effect.gen(function* found() {
      const files = {
        [SHARD]: yield* zipped(
          shardLine("acme-1", { name: "Rex" }) +
            shardLine("acme-10", { name: "Ada" })
        ),
      };
      expect(yield* pet(files, "acme-10")).toStrictEqual({ name: "Ada" });
      expect(yield* pet(files, "acme-2")).toBeNull();
    })
  );

  it.effect("fails rather than call a record absent when it cannot tell", () =>
    Effect.gen(function* unknown() {
      const failures = yield* Effect.forEach(
        [
          {},
          { [SHARD]: "not gzip" },
          { [SHARD]: yield* zipped(shardLine("acme-1", { name: 1 })) },
        ],
        (files) => Effect.flip(pet(files, "acme-1"))
      );
      expect(failures.map(({ _tag, path }) => [_tag, path])).toStrictEqual(
        failures.map(() => ["DataError", SHARD])
      );
    })
  );
});
