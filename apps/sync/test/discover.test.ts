import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer } from "effect";

import { Reading } from "../src/board.ts";
import { discover } from "../src/discover.ts";
import { Records, UNSEARCHED } from "../src/records.ts";
import type { CompanyRecord } from "../src/records.ts";
import { ConsiderBoards } from "../src/vc/consider.ts";
import { memory, refuse, web } from "./support.ts";

const ACME: CompanyRecord = {
  ...UNSEARCHED,
  describedBy: "accel",
  description: "Anvils",
  investors: ["insight-partners", "accel"],
  name: "Acme",
  searched: 0,
  status: "public",
};

const SOLO: CompanyRecord = {
  ...UNSEARCHED,
  describedBy: "",
  description: "",
  investors: ["insight-partners"],
  name: "Solo",
  searched: 0,
  status: null,
};

const RECORDED = new Map([
  ["acme.com", ACME],
  ["solo.io", SOLO],
]);

const discovered = (
  recorded: ReadonlyMap<string, CompanyRecord>,
  answer: Parameters<typeof web>[0]
) =>
  Effect.gen(function* run() {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    return yield* Effect.gen(function* discovering() {
      const records = yield* Records;
      yield* Effect.forEach(recorded, ([domain, record]) =>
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
        ).pipe(Layer.provideMerge(web(answer).layer))
      )
    );
  }).pipe(Effect.provide(NodeServices.layer));

const landingOn = (url: string) => {
  const response = new Response("<title>Home</title>");
  Object.defineProperty(response, "url", { value: url });
  return response;
};

describe("discover", () => {
  it.effect(
    "keeps every company recorded for a firm whose portfolio cannot be read",
    () =>
      Effect.gen(function* down() {
        expect(yield* discovered(RECORDED, () => refuse(503))).toStrictEqual(
          RECORDED
        );
      })
  );

  it.effect(
    "records a company under the domain its homepage forwards to, unless a person corrected it",
    () =>
      Effect.gen(function* moved() {
        const kept = yield* discovered(
          new Map([
            ["acme.com", ACME],
            ["solo.io", { ...SOLO, override: { why: "Checked" } }],
          ]),
          ({ url }) =>
            ({
              "https://acme.com/": landingOn("https://www.acmeworks.com/"),
              "https://solo.io/": landingOn("https://www.solo.com/"),
            })[url] ?? refuse(503)
        );
        expect([...kept.keys()].toSorted()).toStrictEqual([
          "acmeworks.com",
          "solo.io",
        ]);
        expect(kept.get("acmeworks.com")).toStrictEqual(ACME);
      })
  );
});
