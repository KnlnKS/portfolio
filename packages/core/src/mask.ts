import type { Investor } from "./domain.ts";

export const bitmask = (codes: Iterable<number>) => {
  let mask = 0;
  for (const code of codes) {
    mask |= 1 << code;
  }
  return mask;
};

// Investors are a bitmask per company, in the order the snapshot lists them.
export const investorMask = (
  investors: readonly Investor[],
  slugs: readonly string[]
) =>
  bitmask(
    investors.flatMap(({ slug }, bit) => (slugs.includes(slug) ? [bit] : []))
  );

export const investorSlugs = (investors: readonly Investor[], mask: number) =>
  investors.flatMap(({ slug }, bit) => (mask & (1 << bit) ? [slug] : []));
