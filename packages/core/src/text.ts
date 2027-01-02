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
    .replaceAll(/[-–—/À-ɏḀ-ỿ]/gu, (letter) =>
      "-–—/".includes(letter) ? " " : letter.normalize("NFD").charAt(0)
    );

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

const latin = (code: number) => code >= 97 && code <= 122;

const joins = (code = 0) =>
  latin(code) ||
  (code >= 48 && code <= 57) ||
  (code >= 0xc0 && code < FIRST_UNSPACED_SCRIPT);

const splits = (text: string, at: number) =>
  !(joins(text.codePointAt(at - 1)) && joins(text.codePointAt(at)));

const foldRows = (rows: Strings) => {
  const text = folded(rows.text);
  const starts = Array.from({ length: 26 }, (): number[] => []);
  for (let row = 0; row < rows.count; row += 1) {
    const end = rows.offsets[row + 1] ?? 0;
    let inWord = false;
    for (let at = rows.offsets[row] ?? 0; at < end; at += 1) {
      const code = text.codePointAt(at) ?? 0;
      if (!inWord && latin(code)) {
        starts[code - 97]?.push(row, at);
      }
      inWord = joins(code);
    }
  }
  return { ...rows, text, starts };
};

type Folded = ReturnType<typeof foldRows>;

export const foldedRows = (rows: Strings) => lazy(() => foldRows(rows));

const markHits = (
  { count, offsets, text, starts }: Folded,
  needle: string,
  least: number,
  hits = new Uint8Array(count)
) => {
  const mark = (row: number, position: number) => {
    const hit = splits(text, position + needle.length) ? HIT.whole : HIT.starts;
    if (hit >= least) {
      hits[row] = Math.max(hits[row] ?? 0, hit);
    }
  };
  const candidates = starts[(needle.codePointAt(0) ?? 0) - 97];
  if (candidates && least !== HIT.inside) {
    for (let i = 0; i < candidates.length; i += 2) {
      const position = candidates[i + 1] ?? 0;
      if (text.startsWith(needle, position)) {
        mark(candidates[i] ?? 0, position);
      }
    }
    return hits;
  }
  let row = 0;
  let position = text.indexOf(needle);
  while (position !== -1) {
    while ((offsets[row + 1] ?? Infinity) <= position) {
      row += 1;
    }
    if (least === HIT.inside) {
      hits[row] = HIT.inside;
    } else if (splits(text, position)) {
      mark(row, position);
    }
    position = text.indexOf(needle, position + 1);
  }
  return hits;
};

export const markPhrase = (rows: Folded, query: string) =>
  markHits(
    rows,
    wordsIn(query)
      .map(({ word }) => word)
      .join(" "),
    HIT.starts
  );

export const markWords = <Name extends string>(
  query: string,
  columns: Readonly<Record<Name, Folded>>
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
    return Object.values<Uint8Array>(starting).some(
      (found) => found.includes(HIT.starts) || found.includes(HIT.whole)
    )
      ? starting
      : mark(HIT.inside);
  });
