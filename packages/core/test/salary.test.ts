import { describe, expect, it } from "@effect/vitest";

import { formatSalary } from "../src/salary.ts";

describe("formatSalary", () => {
  it.each([
    [180, 240, "USD", "$180–240k"],
    [110, 140, "EUR", "€110–140k"],
    [150, 150, "GBP", "£150k"],
    [0, 200, "USD", "$200k"],
    [200, 0, "USD", "$200k"],
    [900, 1200, "USD", "$900k–1.2M"],
    [1000, 2500, "JPY", "¥1–2.5M"],
    [90, 120, "SEK", "SEK 90–120k"],
    [0, 0, "USD", ""],
  ])("%d–%d thousand %s → %s", (min, max, currency, shown) => {
    expect(formatSalary(min, max, { currency, kind: "yearly" })).toBe(shown);
  });

  it("marks pay that takes meeting a target", () => {
    expect(formatSalary(200, 250, { currency: "USD", kind: "onTarget" })).toBe(
      "$200–250k OTE"
    );
  });

  it.each([
    [2238, 2542, "$22.38–25.42/hr"],
    [2000, 2550, "$20–25.50/hr"],
    [6000, 6000, "$60/hr"],
  ] as const)("%d–%d cents an hour → %s", (min, max, shown) => {
    const rate = { currency: "USD", kind: "hourly" } as const;
    expect(formatSalary(min, max, rate)).toBe(shown);
    expect(formatSalary(min, max, { ...rate, kind: "casual" })).toBe(shown);
  });
});
