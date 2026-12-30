import { Record } from "effect";

import type { Counts } from "./domain.ts";
import { membersOf } from "./lists.ts";
import type { Lists } from "./lists.ts";
import type { Numbers } from "./table.ts";

export interface Facet {
  readonly codes: ArrayLike<number>;
  readonly counts: Uint32Array;
  readonly named: (counts: Uint32Array) => Counts;
  readonly passing: Uint8Array | undefined;
}

const countsOf = (
  slugs: readonly (number | string)[],
  amounts: ArrayLike<number>
): Counts =>
  Object.fromEntries(slugs.map((slug, at) => [slug, amounts[at] ?? 0]));

const coded = <A>(
  codes: Numbers,
  values: readonly A[],
  selected: readonly A[]
) => ({
  codes,
  counts: new Uint32Array(values.length + 1),
  passing:
    selected.length === 0
      ? undefined
      : Uint8Array.from([
          0,
          ...values.map((value) => Number(selected.includes(value))),
        ]),
});

export const oneOf = <A extends string>(
  codes: Numbers,
  values: readonly A[],
  selected: readonly A[]
): Facet => ({
  ...coded(codes, values, selected),
  named: (counts) => countsOf(values, counts.subarray(1)),
});

export const atLeast = <A extends number>(
  codes: Numbers,
  steps: readonly A[],
  least: A | 0
): Facet => ({
  ...coded(codes, steps, least === 0 ? [] : steps.slice(steps.indexOf(least))),
  named: (counts) => {
    const sums = [...counts];
    for (let at = sums.length - 2; at >= 0; at -= 1) {
      sums[at] = (sums[at] ?? 0) + (sums[at + 1] ?? 0);
    }
    return countsOf(["", ...steps], sums);
  },
});

export const inLists = (
  codes: ArrayLike<number>,
  lists: Lists,
  members: readonly { readonly slug: string }[],
  passing: Uint8Array | undefined
): Facet => ({
  codes,
  counts: new Uint32Array(lists.start.length - 1),
  named: (counts) => {
    const sums = new Uint32Array(members.length);
    for (const [list, amount] of counts.entries()) {
      if (amount > 0) {
        for (const member of membersOf(lists, list)) {
          sums[member] = (sums[member] ?? 0) + amount;
        }
      }
    }
    return countsOf(
      members.map(({ slug }) => slug),
      sums
    );
  },
  passing,
});

export const through = (
  owners: ArrayLike<number>,
  { codes, counts: slots, named, passing }: Facet
): Facet => ({
  codes: owners,
  counts: new Uint32Array(codes.length),
  named: (counts) => {
    const sums = new Uint32Array(slots.length);
    for (const [owner, amount] of counts.entries()) {
      const slot = codes[owner] ?? 0;
      sums[slot] = (sums[slot] ?? 0) + amount;
    }
    return named(sums);
  },
  passing: passing && Uint8Array.from(codes, (slot) => passing[slot] ?? 0),
});

export const tally = ({ codes, counts }: Facet, at: number) => {
  const slot = codes[at] ?? 0;
  counts[slot] = (counts[slot] ?? 0) + 1;
};

export const countsIn = <Name extends string>(
  facets: Readonly<Record<Name, Facet>>
) => Record.map(facets, ({ counts, named }) => named(counts));

export const passes = ({ passing, codes }: Facet, at: number) =>
  passing === undefined || passing[codes[at] ?? 0] === 1;

export const sift = (
  count: number,
  keeps: (at: number) => boolean,
  facets: readonly Facet[],
  found: (at: number) => void
) => {
  const narrowing = facets.filter(({ passing }) => passing !== undefined);
  for (let at = 0; at < count; at += 1) {
    if (keeps(at)) {
      let missed: Facet | undefined;
      let misses = 0;
      for (const facet of narrowing) {
        if (!passes(facet, at)) {
          missed = facet;
          misses += 1;
        }
      }
      if (misses === 0) {
        found(at);
      } else if (misses === 1 && missed) {
        tally(missed, at);
      }
    }
  }
};
