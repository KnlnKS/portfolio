import type { Investor } from "./domain.ts";

const MASK_BITS = 32;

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
) => {
  if (investors.length > MASK_BITS) {
    throw new RangeError(
      `${investors.length} investors do not fit a ${MASK_BITS}-bit mask. Bits past ${MASK_BITS} wrap onto the first investors. Fix: widen the investor columns before adding more.`
    );
  }
  return bitmask(
    investors.flatMap(({ slug }, bit) => (slugs.includes(slug) ? [bit] : []))
  );
};

export const investorSlugs = (investors: readonly Investor[], mask: number) =>
  investors.flatMap(({ slug }, bit) => (mask & (1 << bit) ? [slug] : []));
