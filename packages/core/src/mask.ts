import type { Investor } from "./domain.ts";
import { countsOf } from "./facet.ts";
import type { Numbers } from "./table.ts";

type Firms = readonly Pick<Investor, "slug">[];

const WORD_BITS = 32;

const wordsFor = (investors: Firms) => Math.ceil(investors.length / WORD_BITS);

const wordOf = (bit: number) => Math.floor(bit / WORD_BITS);
const bitOf = (bit: number) => 1 << (bit % WORD_BITS);

export const investorMasks = (
  investors: Firms,
  rows: readonly (readonly string[])[]
) => {
  const words = wordsFor(investors);
  const bits = new Map(investors.map(({ slug }, bit) => [slug, bit]));
  const masks = new Uint32Array(rows.length * words);
  for (const [row, slugs] of rows.entries()) {
    for (const slug of slugs) {
      const bit = bits.get(slug);
      if (bit !== undefined) {
        const at = row * words + wordOf(bit);
        masks[at] = (masks[at] ?? 0) | bitOf(bit);
      }
    }
  }
  return masks;
};

export const investorSlugs = (
  investors: Firms,
  masks: Numbers,
  row: number
) => {
  const first = row * wordsFor(investors);
  return investors.flatMap(({ slug }, bit) =>
    (masks[first + wordOf(bit)] ?? 0) & bitOf(bit) ? [slug] : []
  );
};

const overlapping = (masks: Numbers, wanted: Uint32Array) => {
  const words = wanted.length;
  const backed = new Uint8Array(masks.length / words);
  for (let at = 0; at < masks.length; at += 1) {
    if ((masks[at] ?? 0) & (wanted[at % words] ?? 0)) {
      backed[Math.floor(at / words)] = 1;
    }
  }
  return backed;
};

export const markBacked = (
  investors: Firms,
  masks: Numbers,
  slugs: readonly string[]
) => {
  const wanted = investorMasks(investors, [slugs]);
  return wanted.some((word) => word !== 0)
    ? overlapping(masks, wanted)
    : undefined;
};

const lowestBit = (word: number) => 31 - Math.clz32(word & -word);

export const countBacked = (
  investors: Firms,
  masks: Numbers,
  amounts: ArrayLike<number>
) => {
  const words = wordsFor(investors);
  const sums = investors.map(() => 0);
  for (let at = 0; at < masks.length; at += 1) {
    const amount = amounts[Math.floor(at / words)] ?? 0;
    let rest = amount > 0 ? (masks[at] ?? 0) : 0;
    while (rest !== 0) {
      const bit = (at % words) * WORD_BITS + lowestBit(rest);
      sums[bit] = (sums[bit] ?? 0) + amount;
      rest &= rest - 1;
    }
  }
  return countsOf(
    investors.map(({ slug }) => slug),
    sums
  );
};
