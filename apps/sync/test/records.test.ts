import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Exit, FileSystem, Path, Schema } from "effect";

import { selection } from "../src/read.ts";
import {
  CompanyRecord,
  Records,
  UNSEARCHED,
  addressed,
  effective,
  isSearchable,
  recordText,
} from "../src/records.ts";

const ACME: CompanyRecord = {
  ...UNSEARCHED,
  describedBy: "",
  description: "",
  investors: [],
  name: "Acme",
  slug: null,
  status: null,
};

const REDDIT: CompanyRecord = {
  ...ACME,
  board: { ats: "greenhouse", board: "reddit" },
  investors: ["a16z"],
  name: "Reddit",
  override: { aliases: ["redditinc.com"], status: "public", why: "checked" },
  searched: 20_430,
  status: "public",
};

const inFolder = Effect.fnUntraced(function* inFolder<A, E>(
  use: (
    records: Records["Service"],
    file: (domain: string) => string,
    fs: FileSystem.FileSystem
  ) => Effect.Effect<A, E>
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  const records = yield* Effect.provide(Records, Records.layer(root));
  return yield* use(records, (domain) => path.join(root, `${domain}.json`), fs);
}, Effect.provide(NodeServices.layer));

describe("Records", () => {
  it.effect(
    "skips an excluded employer before limiting a shared board to one company",
    () =>
      inFolder(
        Effect.fnUntraced(function* select(records) {
          yield* records.write("a.com", {
            ...REDDIT,
            override: { excluded: true, why: "Excluded by hand" },
          });
          yield* records.write("reddit.com", REDDIT);
          const { companies } = yield* selection([], 1).pipe(
            Effect.provideService(Records, records)
          );
          expect(companies.map(({ domain }) => domain)).toStrictEqual([
            "reddit.com",
          ]);
        })
      )
  );

  it("writes a record with its name first and its search as a date", () => {
    expect(recordText(REDDIT)).toBe(`{
  "name": "Reddit",
  "status": "public",
  "investors": [
    "a16z"
  ],
  "board": {
    "ats": "greenhouse",
    "board": "reddit"
  },
  "searched": "2025-12-08",
  "override": {
    "status": "public",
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
      searched: Schema.NullOr(between(0, 100_000)),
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
});

describe("addressed", () => {
  it("gives a name's own address to the company no record sends elsewhere", () => {
    expect(
      addressed(
        new Map([
          ["acme.com", ACME],
          ["acme.ai", { ...ACME, slug: "acme-ai" }],
          ["old.com", { ...ACME, name: "New", slug: "old" }],
          ["byhand.com", { ...ACME, name: "Old" }],
        ])
      ).map(({ domain, slug }) => [domain, slug])
    ).toStrictEqual([
      ["acme.ai", "acme-ai"],
      ["acme.com", "acme"],
      ["byhand.com", "byhand-com"],
      ["old.com", "old"],
    ]);
  });
});

describe("isSearchable", () => {
  const acme = { domain: "acme.com", names: ["Acme"], status: null };
  const searched = (
    company: Partial<Parameters<typeof isSearchable>[0]>,
    override?: Parameters<typeof isSearchable>[1]
  ) => isSearchable({ ...acme, ...company }, override);

  it("searches for a board unless a person set one, the company shut down, or it was bought and is listed on its buyer's site", () => {
    expect([
      searched({}),
      searched({ status: "acquired" }),
      searched({ names: ["Acme", "Roadrunner"], status: "acquired" }),
      searched({ names: ["Roadrunner"], status: "acquired" }),
      searched({ names: ["Roadrunner"], status: "public" }),
      searched({ status: "inactive" }),
      searched({}, { board: null, why: "checked" }),
    ]).toStrictEqual([true, true, true, false, true, false, false]);
  });
});

describe("effective", () => {
  const ON_LEVER = { ats: "lever" as const, board: "acme" };
  const BY_HAND = { ats: "ashby" as const, board: "acme" };
  const found = { ...ACME, board: ON_LEVER, guessed: true };

  it("uses a verified backup only until discovery finds an employer board", () => {
    const override = { fallbackBoard: BY_HAND, why: "Checked" };
    expect(effective({ ...ACME, board: null, override }).board).toEqual(
      BY_HAND
    );
    expect(effective({ ...ACME, board: ON_LEVER, override }).board).toEqual(
      ON_LEVER
    );
  });

  it("takes a person's board, name and status over what the sites said, and a fallback status only where they say none", () => {
    expect(
      [
        found,
        { ...found, override: { board: null, why: "checked" } },
        { ...found, override: { board: BY_HAND, why: "checked" } },
        { ...found, override: { name: "ACME", why: "checked" } },
        { ...found, override: { status: "acquired" as const, why: "checked" } },
        { ...found, status: "public" as const },
        {
          ...found,
          override: { fallback: "private" as const, why: "checked" },
        },
        {
          ...found,
          override: { fallback: "private" as const, why: "checked" },
          status: "acquired" as const,
        },
        {
          ...found,
          override: {
            board: ON_LEVER,
            status: "acquired" as const,
            why: "checked",
          },
        },
      ].map((record) => {
        const { board, guessed, name, status } = effective(record);
        return { board, guessed, name, status };
      })
    ).toStrictEqual([
      { board: ON_LEVER, guessed: true, name: "Acme", status: null },
      { board: null, guessed: false, name: "Acme", status: null },
      { board: BY_HAND, guessed: false, name: "Acme", status: null },
      { board: ON_LEVER, guessed: true, name: "ACME", status: null },
      { board: ON_LEVER, guessed: true, name: "Acme", status: "acquired" },
      { board: ON_LEVER, guessed: true, name: "Acme", status: "public" },
      { board: ON_LEVER, guessed: true, name: "Acme", status: "private" },
      { board: ON_LEVER, guessed: true, name: "Acme", status: "acquired" },
      { board: ON_LEVER, guessed: false, name: "Acme", status: "acquired" },
    ]);
  });

  it.each([
    { investors: [], expected: ["spark"] },
    { investors: ["a16z", "spark", "neo"], expected: ["a16z", "spark"] },
  ])(
    "combines checked credits with $investors, excluding rejected ones",
    ({ investors, expected }) => {
      expect(
        effective({
          ...ACME,
          investors,
          override: {
            backedBy: ["spark", "neo"],
            notBackedBy: ["neo"],
            why: "checked",
          },
        }).investors
      ).toEqual(expected);
    }
  );

  it("tells a company in a person's words, credited to no firm", () => {
    const { describedBy, description } = effective({
      ...found,
      describedBy: "redpoint",
      description: "Pure Storage sells flash storage.",
      override: {
        description: "Everpure sells flash storage.",
        why: "checked",
      },
    });
    expect({ describedBy, description }).toStrictEqual({
      describedBy: "",
      description: "Everpure sells flash storage.",
    });
  });

  it("has a part of its board to itself only where a person names departments to keep", () => {
    expect(
      [[], ["Our Team", "-Clients"], ["-Clients"]].map(
        (departments) =>
          effective({ ...found, override: { departments, why: "checked" } })
            .part
      )
    ).toStrictEqual(["", "Our Team", ""]);
  });

  it("owns every department of its board but those a person drops, or only those a person names", () => {
    const owners = [[], ["Our Team"], ["-Clients"]].map(
      (departments) =>
        effective({ ...found, override: { departments, why: "checked" } }).owns
    );
    expect(
      ["Our Team", "Clients", "", " Clients "].map((department) =>
        owners.map((owns) => owns(department, "Engineer"))
      )
    ).toStrictEqual([
      [true, true, true],
      [true, false, false],
      [true, false, true],
      [true, false, false],
    ]);
  });
});
