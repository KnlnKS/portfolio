import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { decodeTable, encodeTable, strings } from "../src/table.ts";
import { markHits, oneLine } from "../src/text.ts";
import { upTo } from "./support.ts";

const column = (rows: readonly string[]) =>
  strings(decodeTable(encodeTable(null, { rows }).buffer, Schema.Null), "rows");

describe("markHits", () => {
  it.prop(
    "marks exactly the rows whose own text holds the needle",
    {
      needle: Schema.Literals(["a", "b", "ab", "ba", "aab", "bb", "a b"]),
      rows: upTo(
        30,
        Schema.Literals(["", "a", "b", "ab", "ba", "aa b", "bab"])
      ),
    },
    ({ needle, rows }) => {
      expect([...markHits(rows.join(""), column(rows), needle)]).toStrictEqual(
        rows.map((row) => (row.includes(needle) ? 1 : 0))
      );
    }
  );
});

describe("oneLine", () => {
  it.prop(
    "keeps the words and puts one space between them",
    { text: Schema.String },
    ({ text }) => {
      expect(oneLine(text)).toBe(text.split(/\s+/u).filter(Boolean).join(" "));
    }
  );
});
