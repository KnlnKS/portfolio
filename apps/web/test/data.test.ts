import { describe, expect, it } from "@effect/vitest";
import { shardLine, shardPath } from "@portfolio/core/ids";
import { gzip } from "@portfolio/core/snapshot";
import { Effect, Schema } from "effect";

import { Data } from "../src/data.ts";
import { site } from "./support.ts";

const Pet = Schema.Struct({ name: Schema.String });
const PETS = { path: "pets.json", schema: Pet };
const SHARD = shardPath("acme-10");
const NEIGHBOUR =
  Array.from({ length: 2 ** 16 }, (_, n) => `acme-${n}`).find(
    (key) => key !== "acme-10" && shardPath(key) === SHARD
  ) ?? "";

const zipped = (text: string) => gzip(new TextEncoder().encode(text));

const pet = (files: Readonly<Record<string, BodyInit>>, key: string) =>
  Effect.flatMap(Data, (data) => data.record(key, Pet)).pipe(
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
  it.effect("finds a record in the shard its key falls in", () =>
    Effect.gen(function* found() {
      const files = {
        [SHARD]: yield* zipped(
          shardLine("acme-1", { name: "Rex" }) +
            shardLine("acme-10", { name: "Ada" })
        ),
      };
      expect(yield* pet(files, "acme-10")).toStrictEqual({ name: "Ada" });
      expect(yield* pet(files, NEIGHBOUR)).toBeNull();
    })
  );

  it.effect("fails rather than call a record absent when it cannot tell", () =>
    Effect.gen(function* unknown() {
      const failures = yield* Effect.forEach(
        [
          {},
          { [SHARD]: "not gzip" },
          { [SHARD]: yield* zipped(shardLine("acme-10", { name: 1 })) },
        ],
        (files) => Effect.flip(pet(files, "acme-10"))
      );
      expect(failures.map(({ _tag, path }) => [_tag, path])).toStrictEqual(
        failures.map(() => ["DataError", SHARD])
      );
    })
  );
});
