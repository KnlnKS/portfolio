import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";

import { Reading } from "../src/board.ts";
import { discover } from "../src/discover.ts";
import { Records, UNSEARCHED } from "../src/records.ts";
import type { CompanyRecord } from "../src/records.ts";
import { ConsiderBoards } from "../src/vc/consider.ts";
import { memory, refuse, web } from "./support.ts";

const RECORDED = new Map<string, CompanyRecord>([
  [
    "acme.com",
    {
      ...UNSEARCHED,
      describedBy: "accel",
      description: "Anvils",
      investors: ["insight-partners", "accel"],
      name: "Acme",
      searched: 0,
      status: "public",
    },
  ],
  [
    "solo.io",
    {
      ...UNSEARCHED,
      describedBy: "",
      description: "",
      investors: ["insight-partners"],
      name: "Solo",
      searched: 0,
      status: null,
    },
  ],
]);

describe("discover", () => {
  it.effect(
    "keeps every company recorded for a firm whose portfolio cannot be read",
    () =>
      Effect.gen(function* down() {
        const fs = yield* FileSystem.FileSystem;
        const root = yield* fs.makeTempDirectoryScoped();
        const unreachable = web(() => refuse(503)).layer;
        const kept = yield* Effect.gen(function* run() {
          const records = yield* Records;
          yield* Effect.forEach(RECORDED, ([domain, record]) =>
            records.write(domain, record)
          );
          yield* discover();
          return yield* records.read;
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              Records.layer(root),
              memory().layer,
              Reading.layer,
              ConsiderBoards.layer
            ).pipe(Layer.provideMerge(unreachable))
          )
        );
        expect(kept).toStrictEqual(RECORDED);
      }).pipe(Effect.provide(NodeServices.layer))
  );
});
