import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Exit, FileSystem, Path, Schema } from "effect";

import { CompanyRecord, Records, recordText } from "../src/records.ts";

const REDDIT: CompanyRecord = {
  board: { ats: "greenhouse", board: "reddit" },
  investors: ["a16z"],
  name: "Reddit",
  override: { aliases: ["redditinc.com"], status: "exited", why: "checked" },
  searched: 20_430,
  status: "exited",
};

const inFolder = <A, E>(
  use: (
    records: Records["Service"],
    file: (domain: string) => string,
    fs: FileSystem.FileSystem
  ) => Effect.Effect<A, E>
) =>
  Effect.gen(function* folder() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped();
    const records = yield* Effect.provide(Records, Records.layer(root));
    return yield* use(
      records,
      (domain) => path.join(root, `${domain}.json`),
      fs
    );
  }).pipe(Effect.provide(NodeServices.layer));

describe("Records", () => {
  it("writes a record with its name first and its search as a date", () => {
    expect(recordText(REDDIT)).toBe(`{
  "name": "Reddit",
  "status": "exited",
  "investors": [
    "a16z"
  ],
  "board": {
    "ats": "greenhouse",
    "board": "reddit"
  },
  "searched": "2025-12-08",
  "override": {
    "status": "exited",
    "aliases": [
      "redditinc.com"
    ],
    "why": "checked"
  }
}
`);
  });

  it.effect.prop(
    "reads back every record it wrote, each field and search day in it",
    {
      record: CompanyRecord,
      searched: Schema.UndefinedOr(between(0, 100_000)),
    },
    ({ record, searched }) =>
      inFolder(
        Effect.fnUntraced(function* roundTrip(records) {
          const written = { ...record, searched };
          yield* records.write("acme.com", written);
          expect((yield* records.read).get("acme.com")).toEqual(written);
        })
      )
  );

  it.effect("leaves a file alone when its record has not changed", () =>
    inFolder(
      Effect.fnUntraced(function* unchanged(records, file, fs) {
        yield* records.write("reddit.com", REDDIT);
        const before = yield* fs.stat(file("reddit.com"));
        yield* records.write("reddit.com", REDDIT);
        const after = yield* fs.stat(file("reddit.com"));
        expect(after.mtime).toStrictEqual(before.mtime);
      })
    )
  );

  it.effect("refuses to go on when one record does not decode", () =>
    inFolder(
      Effect.fnUntraced(function* broken(records, file, fs) {
        yield* records.write("reddit.com", REDDIT);
        yield* fs.writeFileString(file("acme.com"), '{"name": "Acme"}');
        const exit = yield* Effect.exit(records.read);
        expect(Exit.isFailure(exit)).toBe(true);
        expect(String(exit)).toContain("acme.com.json is not a company record");
      })
    )
  );

  it.effect("forgets a company it was told to remove", () =>
    inFolder(
      Effect.fnUntraced(function* removed(records) {
        yield* records.write("reddit.com", REDDIT);
        yield* records.write("acme.com", { investors: [], name: "Acme" });
        yield* records.remove("acme.com");
        expect([...(yield* records.read).keys()]).toStrictEqual(["reddit.com"]);
      })
    )
  );
});
