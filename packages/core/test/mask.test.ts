import { describe, expect, it } from "@effect/vitest";

import { investorMask, investorSlugs } from "../src/mask.ts";
import { between, upTo } from "./support.ts";

const named = (count: number) =>
  Array.from({ length: count }, (_, at) => ({
    domain: "",
    name: `Firm ${at}`,
    slug: `firm-${at}`,
    url: "",
  }));

describe("investor masks", () => {
  it.prop(
    "give back the known investors they were made from, in listing order",
    { count: between(0, 32), picked: upTo(8, between(0, 40)) },
    ({ count, picked }) => {
      const investors = named(count);
      const slugs = picked.map((at) => `firm-${at}`);
      expect(
        investorSlugs(investors, investorMask(investors, slugs))
      ).toStrictEqual(
        investors.map(({ slug }) => slug).filter((slug) => slugs.includes(slug))
      );
    }
  );

  it("refuse more investors than a mask has bits", () => {
    expect(() => investorMask(named(33), [])).toThrow(RangeError);
  });
});
