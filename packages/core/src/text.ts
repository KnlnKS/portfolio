import type { Strings } from "./table.ts";

export const lazy = <A>(make: () => A) => {
  let value: { readonly current: A } | undefined;
  return () => (value ??= { current: make() }).current;
};

// U+0130 is the one BMP character whose lowercase form is longer than itself;
// folding it keeps `text.toLowerCase()` aligned with the column's offsets.
export const foldable = (value: string) => value.replaceAll("İ", "I");

export const oneLine = (value: string) => value.replaceAll(/\s+/gu, " ").trim();

export const tokens = (query: string) =>
  query.toLowerCase().split(/\s+/u).filter(Boolean);

/** Marks every row of a lowercased string column that contains `needle`. */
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
