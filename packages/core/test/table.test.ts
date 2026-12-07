import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  code,
  decodeTable,
  encodeTable,
  stringAt,
  strings,
  u16,
  u32,
  u8,
  uncode,
} from "../src/table.ts";
import { between, upTo } from "./support.ts";

const Meta = Schema.Struct({
  label: Schema.String,
  sizes: upTo(4, between(0, 9)),
});

const texts = (column: ReturnType<typeof strings>) =>
  Array.from({ length: column.count }, (_, at) => stringAt(column, at));

const UNLABELLED: typeof Meta.Type = { label: "", sizes: [] };

const roundTrip = (
  columns: Parameters<typeof encodeTable>[1],
  meta = UNLABELLED
) => decodeTable(encodeTable(meta, columns).buffer, Meta);

describe("table", () => {
  it.prop(
    "gives back the meta and every column it was given",
    {
      bytes: upTo(40, between(0, 2 ** 8 - 1)),
      longs: upTo(40, between(0, 2 ** 32 - 1)),
      meta: Meta,
      text: upTo(40, Schema.String),
      shorts: upTo(40, between(0, 2 ** 16 - 1)),
    },
    ({ bytes, longs, meta, shorts, text }) => {
      const names = text.map((name) => name.toWellFormed());
      const table = roundTrip(
        {
          bytes: Uint8Array.from(bytes),
          longs: Uint32Array.from(longs),
          names,
          shorts: Uint16Array.from(shorts),
        },
        meta
      );
      expect(table.meta).toEqual(meta);
      expect([...u8(table, "bytes")]).toStrictEqual(bytes);
      expect([...u16(table, "shorts")]).toStrictEqual(shorts);
      expect([...u32(table, "longs")]).toStrictEqual(longs);
      expect(texts(strings(table, "names"))).toStrictEqual(names);
    }
  );

  it("keeps strings whose UTF-8 and UTF-16 lengths differ apart", () => {
    const names = ["héllo", "", "😀 remote", "İstanbul", "東京"];
    expect(texts(strings(roundTrip({ names }), "names"))).toStrictEqual(names);
  });

  it("refuses a column read as the wrong kind", () => {
    const table = roundTrip({ bytes: Uint8Array.of(1), names: ["a"] });
    expect(() => u32(table, "bytes")).toThrow(TypeError);
    expect(() => strings(table, "bytes")).toThrow(TypeError);
    expect(() => u8(table, "absent")).toThrow(TypeError);
  });

  it.prop(
    "stores a value among known ones, or its absence, as one small number",
    { at: between(-1, 3) },
    ({ at }) => {
      const values = ["a", "b", "c", "d"];
      const value = values[at] ?? null;
      expect(uncode(values, code(values, value))).toBe(value);
    }
  );
});
