import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  decodeTable,
  encodeTable,
  numbers,
  stringAt,
  strings,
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
) => {
  const { buffer } = encodeTable(meta, columns);
  const table = decodeTable(buffer, Meta);
  buffer.transfer(0);
  return table;
};

const WIDTHS = [2 ** 8, 2 ** 16, 2 ** 32];

describe("table", () => {
  it.prop(
    "preserves the metadata, single-line strings and every integer width after releasing the source buffer",
    {
      meta: Meta,
      numbered: upTo(
        4,
        upTo(20, Schema.Literals([0, 1, ...WIDTHS.map((width) => width - 1)]))
      ),
      text: upTo(40, Schema.String),
      widened: upTo(3, Schema.Literals(WIDTHS.slice(0, -1))),
    },
    ({ meta, numbered, text, widened }) => {
      const names = text.map((name) => name.toWellFormed());
      const columns = [...numbered, widened];
      const table = roundTrip(
        {
          ...Object.fromEntries(
            columns.map((column, at) => [`${at}`, Uint32Array.from(column)])
          ),
          names,
        },
        meta
      );
      expect(table.meta).toEqual(meta);
      expect(
        columns.map((_, at) => [...numbers(table, `${at}`)])
      ).toStrictEqual(columns);
      expect(texts(strings(table, "names"))).toStrictEqual(
        names.map((name) => name.replaceAll("\n", " "))
      );
    }
  );

  it("keeps strings whose UTF-8 and UTF-16 lengths differ apart", () => {
    const names = ["héllo", "", "😀 remote", "İstanbul", "東京"];
    expect(texts(strings(roundTrip({ names }), "names"))).toStrictEqual(names);
  });

  it("refuses a column read as the wrong kind", () => {
    const table = roundTrip({ bytes: Uint32Array.of(1), names: ["a"] });
    expect(() => numbers(table, "names")).toThrow(TypeError);
    expect(() => strings(table, "bytes")).toThrow(TypeError);
    expect(() => numbers(table, "absent")).toThrow(TypeError);
  });
});
