import { describe, expect, it } from "@effect/vitest";

import { formatSalary } from "../src/salary.ts";

describe("formatSalary", () => {
  it.each([
    [180, 240, "USD", "$180–240k"],
    [199.999, 230, "USD", "$199–230k"],
    [110, 140, "EUR", "€110–140k"],
    [150, 150, "GBP", "£150k"],
    [0, 200, "USD", "Up to $200k"],
    [200, 0, "USD", "$200k"],
    [900, 1200, "USD", "$900k–1.2M"],
    [1000, 2500, "JPY", "¥1–2.5M"],
    [90, 120, "SEK", "SEK 90–120k"],
    [0, 0, "USD", ""],
  ])("%d–%d thousand %s → %s", (min, max, currency, shown) => {
    expect(
      formatSalary({
        min: min * 1000,
        max: max * 1000,
        currency,
        kind: "yearly",
      })
    ).toBe(shown);
  });

  it("marks pay that takes meeting a target", () => {
    expect(
      formatSalary({
        min: 200_000,
        max: 250_000,
        currency: "USD",
        kind: "onTarget",
      })
    ).toBe("$200–250k OTE");
  });

  it.each([
    [2238, 2542, "$22.38–25.42/hr"],
    [2000, 2550, "$20–25.50/hr"],
    [6000, 6000, "$60/hr"],
  ] as const)("%d–%d cents an hour → %s", (min, max, shown) => {
    const rate = {
      min: min * 20.8,
      max: max * 20.8,
      currency: "USD",
      kind: "hourly",
    } as const;
    expect(formatSalary(rate)).toBe(shown);
    expect(formatSalary({ ...rate, kind: "casual" })).toBe(shown);
  });
});
