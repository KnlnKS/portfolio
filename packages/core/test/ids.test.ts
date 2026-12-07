import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  SHARDS,
  jobKey,
  parseJobKey,
  shardLine,
  shardPath,
  shardPaths,
  shardRecord,
  slugify,
  sortedShard,
} from "../src/ids.ts";
import { between, upTo } from "./support.ts";

const Slug = Schema.Literals(["a", "ab", "a-b", "acme-co", "x9"]);
const Id = between(0, 2 ** 32 - 1);
const Records = upTo(
  12,
  Schema.Struct({ id: between(0, 40), slug: Slug, text: Schema.String })
);

const shardOf = (records: typeof Records.Type) => {
  const byKey = new Map(
    records.map(({ id, slug, text }) => [jobKey(slug, id), { text }])
  );
  return {
    byKey,
    shard: [...byKey].map(([key, record]) => shardLine(key, record)).join(""),
  };
};

describe("job keys", () => {
  it.prop(
    "read back as the company and id they were made from",
    { id: Id, slug: Slug },
    ({ id, slug }) => {
      expect(parseJobKey(jobKey(slug, id))).toStrictEqual({
        companySlug: slug,
        id,
      });
    }
  );
});

describe("shards", () => {
  it.prop(
    "give back each record, and nothing for a key that is only a prefix",
    { absent: between(41, 60), records: Records },
    ({ absent, records }) => {
      const { byKey, shard } = shardOf(records);
      for (const [key, record] of byKey) {
        expect(shardRecord(shard, key)).toBe(JSON.stringify(record));
      }
      expect(shardRecord(shard, jobKey("a", absent))).toBeUndefined();
    }
  );

  it.prop(
    "seal to the kept records in key order, however they arrived",
    { keepEven: Schema.Boolean, records: Records },
    ({ keepEven, records }) => {
      const { byKey, shard } = shardOf(records);
      const keep = (key: string) => !keepEven || key.length % 2 === 0;
      const sealed = sortedShard(shard, keep);
      expect(
        sealed
          .split("\n")
          .filter(Boolean)
          .map((line) => line.slice(0, line.indexOf("\t")))
      ).toStrictEqual([...byKey.keys()].filter(keep).toSorted());
      for (const [key, record] of byKey) {
        expect(shardRecord(sealed, key)).toBe(
          keep(key) ? JSON.stringify(record) : undefined
        );
      }
      expect(
        sortedShard(sealed.split("\n").toReversed().join("\n"), keep)
      ).toBe(sealed);
    }
  );

  it.prop(
    "have a fixed set of paths that every id falls into",
    { id: Id, kind: Schema.Literals(["companies", "jobs"]) },
    ({ id, kind }) => {
      const paths = shardPaths(kind);
      expect(new Set(paths).size).toBe(SHARDS[kind]);
      expect(paths).toContain(shardPath(kind, id));
    }
  );
});

describe("slugify", () => {
  it.prop(
    "leaves only lowercase words joined by single dashes",
    { name: Schema.String },
    ({ name }) => {
      expect(slugify(name)).toMatch(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/u);
      expect(slugify(slugify(name))).toBe(slugify(name));
    }
  );

  it.each([
    ["Pokémon", "pokemon"],
    ["Scale AI, Inc.", "scale-ai-inc"],
    ["  1Password  ", "1password"],
  ])("%s → %s", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});
