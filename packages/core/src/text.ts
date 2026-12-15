import type { Strings } from "./table.ts";

export const lazy = <A>(make: () => A) => {
  let value: { readonly current: A } | undefined;
  return () => (value ??= { current: make() }).current;
};

export const { compare: byName } = new Intl.Collator(undefined, {
  ignorePunctuation: true,
  numeric: true,
});

export const foldable = (value: string) => value.replaceAll("İ", "I");

export const searchable = (value: string) =>
  value
    .normalize("NFD")
    .replaceAll(/[\p{M}.'’]/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const oneLine = (value: string) => value.replaceAll(/\s+/gu, " ").trim();

export const tokens = (query: string) =>
  query.toLowerCase().split(/\s+/u).filter(Boolean);

export const markHits = (
  lower: string,
  { count, offsets }: Strings,
  needle: string
) => {
  const hits = new Uint8Array(count);
  let row = 0;
  let position = lower.indexOf(needle);

  while (position !== -1) {
    while ((offsets[row + 1] ?? Infinity) <= position) {
      row += 1;
    }
    const end = offsets[row + 1] ?? 0;
    if (position + needle.length <= end) {
      hits[row] = 1;
      position = lower.indexOf(needle, end);
    } else {
      position = lower.indexOf(needle, position + 1);
    }
  }
  return hits;
};
