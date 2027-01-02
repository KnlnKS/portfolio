import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { decodeTable, encodeTable, strings } from "../src/table.ts";
import { HIT, foldedRows, markWords, oneLine } from "../src/text.ts";
import { oneTo, upTo } from "./support.ts";

const column = (rows: readonly string[]) =>
  strings(decodeTable(encodeTable(null, { rows }).buffer, Schema.Null), "rows");

const hitsIn = (rows: readonly string[], query: string) =>
  markWords(query, { rows: foldedRows(column(rows))() }).map((hits) => [
    ...hits.rows,
  ]);

const hitOf = (row: string, word: string) => {
  const [starts, whole] = [
    `(?<![a-z0-9])${word}`,
    `(?<![a-z0-9])${word}(?![a-z0-9])`,
  ];
  if (new RegExp(whole, "u").test(row)) {
    return HIT.whole;
  }
  if (new RegExp(starts, "u").test(row)) {
    return HIT.starts;
  }
  return row.includes(word) ? HIT.inside : 0;
};

it.prop(
  "folds mixed whitespace like splitting a line into words",
  {
    parts: upTo(
      40,
      Schema.Literals(["word", "é", " ", "\n", "\t", "\u00A0", "\u2028"])
    ),
  },
  ({ parts }) => {
    const line = parts.join("");
    expect(oneLine(line)).toBe(line.split(/\s+/u).filter(Boolean).join(" "));
  }
);

describe("markWords", () => {
  it.prop(
    "grades each row by its own text as a whole word, the start of one or, for a word that starts none in any row, a part of one",
    {
      query: oneTo(
        3,
        Schema.Literals(["a", "b", "ab", "ba", "aab", "b2", "2", "3a"])
      ),
      rows: upTo(
        30,
        Schema.Literals([
          "",
          "A",
          "b",
          "ab",
          "B-A",
          "aa b",
          "bab",
          "b2/ab",
          "3ab aaab",
          "x2b ab2",
          "(ab)",
        ])
      ),
    },
    ({ query, rows }) => {
      expect(hitsIn(rows, query.join(" "))).toStrictEqual(
        query.map((word) => {
          const hits = rows.map((row) => hitOf(row.toLowerCase(), word));
          const starts = hits.some((hit) => hit > HIT.inside);
          return hits.map((hit) => (starts && hit === HIT.inside ? 0 : hit));
        })
      );
    },
    { arbitrary: { runs: 500 } }
  );

  it.each([
    [
      ["Senior Front-End Engineer", "Sr. Frontend Engineer", "SR FRONT END"],
      ["sr frontend", "Senior front-end", "sr. front end"],
    ],
    [
      [
        "SWE",
        "Software Engineer",
        "Engineer, Software",
        "Software Development Engineer",
      ],
      ["software engineer"],
    ],
    [["C++ Developer"], ["c++"]],
    [
      ["Café Manager", "Café–Manager", "Cafe/Manager"],
      [
        "cafe manager",
        "café-manager",
        "cafe–manager",
        "café—manager",
        "cafe/manager",
      ],
    ],
    [["Développeur"], ["developpeur", "développeur", "de\u0301veloppeur"]],
    [["Istanbul"], ["istanbul", "İstanbul"]],
  ])("finds all of %j however they are asked for: %j", (rows, queries) => {
    const decoys = ["SRE", "Srinivas", "Swedish C", "Frontier", "Endpoint"];
    for (const query of queries) {
      const hits = hitsIn([...rows, ...decoys], query);
      expect(
        [...rows, ...decoys].filter((_, at) => hits.every((word) => word[at]))
      ).toStrictEqual(rows);
    }
  });

  it("finds a word inside text whose script puts no spaces between words", () => {
    expect(hitsIn(["総務補助員", "補助"], "補助")).toStrictEqual([
      [HIT.whole, HIT.whole],
    ]);
  });
});
