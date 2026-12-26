import type { Counts } from "./domain.ts";

export const wantedIn = <A>(values: readonly A[], selected: readonly A[]) =>
  selected.length === 0
    ? undefined
    : Uint8Array.from([
        0,
        ...values.map((value) => Number(selected.includes(value))),
      ]);

export const countsOf = (
  slugs: readonly (number | string)[],
  amounts: ArrayLike<number>
): Counts =>
  Object.fromEntries(slugs.map((slug, at) => [slug, amounts[at] ?? 0]));

export const counted = (values: readonly string[], sums: Uint32Array) =>
  countsOf(values, sums.subarray(1));

export const countedBy = (
  values: readonly string[],
  codes: Uint8Array,
  amounts: ArrayLike<number>
) => {
  const sums = new Uint32Array(values.length + 1);
  for (const [row, slot] of codes.entries()) {
    sums[slot] = (sums[slot] ?? 0) + (amounts[row] ?? 0);
  }
  return counted(values, sums);
};
