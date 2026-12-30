import { Record } from "effect";

import type { Strings } from "./table.ts";

export const lazy = <A>(make: () => A) => {
  let value: { readonly current: A } | undefined;
  return () => (value ??= { current: make() }).current;
};

export const latest = <Key, A>(make: (key: Key) => A) => {
  let kept: { readonly key: Key; readonly value: A } | undefined;
  return (key: Key) => {
    if (kept === undefined || kept.key !== key) {
      kept = { key, value: make(key) };
    }
    return kept.value;
  };
};

export const { compare: byName } = new Intl.Collator(undefined, {
  ignorePunctuation: true,
  numeric: true,
});

export const foldable = (value: string) =>
  value.normalize("NFC").replaceAll("İ", "I");

export const searchable = (value: string) =>
  value
    .normalize("NFD")
    .replaceAll(/[\p{M}.'’]/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const oneLine = (value: string) =>
  value.replaceAll(/\s{2,}|[^\S ]/gu, " ").trim();

const folded = (value: string) =>
  value
    .toLowerCase()
    .replaceAll(/[-–—/]/gu, " ")
    .replaceAll(/[À-ɏḀ-ỿ]/gu, (letter) => letter.normalize("NFD").charAt(0));

export const foldedRows = (rows: Strings) =>
  lazy((): Strings => ({ ...rows, text: folded(rows.text) }));

const SPELLINGS = [
  ["account executive", "ae"],
  ["backend", "back end"],
  ["devops", "dev ops"],
  ["frontend", "front end"],
  ["fullstack", "full stack"],
  ["go to market", "gtm"],
  ["junior", "jr"],
  ["machine learning", "ml"],
  ["quality assurance", "qa"],
  ["senior", "sr"],
  ["site reliability engineer", "sre"],
  ["software engineer", "swe"],
  ["vice president", "vp"],
];

const otherSpellings = new Map(
  SPELLINGS.flatMap((same) =>
    same.map((typed) => [typed, same.filter((other) => other !== typed)])
  )
);

const WORD = new RegExp(
  `(?:${[...otherSpellings.keys()].join("|")})(?!\\S)|\\S+`,
  "gu"
);

const wordsIn = (query: string) =>
  [
    ...folded(foldable(query))
      .replaceAll(/(?:[,\s]|\.(?!\S))+/gu, " ")
      .matchAll(WORD),
  ].flatMap(([typed]) => {
    const others = otherSpellings.get(typed) ?? [];
    return typed.split(" ").map((word) => ({ others, word }));
  });

export const HIT = { inside: 1, starts: 2, whole: 3 } as const;

const FIRST_UNSPACED_SCRIPT = 0x20_00;

const joins = (code = 0) =>
  (code >= 97 && code <= 122) ||
  (code >= 48 && code <= 57) ||
  (code >= 0xc0 && code < FIRST_UNSPACED_SCRIPT);

const splits = (text: string, at: number) =>
  !(joins(text.codePointAt(at - 1)) && joins(text.codePointAt(at)));

const markHits = (
  { count, offsets, text }: Strings,
  needle: string,
  least: number,
  hits = new Uint8Array(count)
) => {
  let row = 0;
  let position = text.indexOf(needle);

  while (position !== -1) {
    while ((offsets[row + 1] ?? Infinity) <= position) {
      row += 1;
    }
    let hit: number = HIT.inside;
    if (splits(text, position)) {
      hit = splits(text, position + needle.length) ? HIT.whole : HIT.starts;
    }
    if (hit >= least) {
      hits[row] = Math.max(hits[row] ?? 0, hit);
    }
    position = text.indexOf(
      needle,
      hit === HIT.whole ? offsets[row + 1] : position + 1
    );
  }
  return hits;
};

export const markPhrase = (rows: Strings, query: string) =>
  markHits(
    rows,
    wordsIn(query)
      .map(({ word }) => word)
      .join(" "),
    HIT.starts
  );

export const markWords = <Name extends string>(
  query: string,
  columns: Readonly<Record<Name, Strings>>
) =>
  wordsIn(query).map(({ others, word }) => {
    const mark = (least: number) =>
      Record.map(columns, (rows) => {
        const found = markHits(rows, word, least);
        for (const other of others) {
          markHits(rows, other, HIT.whole, found);
        }
        return found;
      });
    const starting = mark(HIT.starts);
    return Object.values<Uint8Array>(starting).some((found) =>
      found.some(Boolean)
    )
      ? starting
      : mark(HIT.inside);
  });
