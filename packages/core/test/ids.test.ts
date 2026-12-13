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
    "have a fixed set of paths that every key falls into",
    { key: Schema.String },
    ({ key }) => {
      const paths = shardPaths();
      expect(new Set(paths).size).toBe(SHARDS);
      expect(paths).toContain(shardPath(key));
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
