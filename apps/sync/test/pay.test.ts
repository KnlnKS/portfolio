import { describe, expect, it } from "@effect/vitest";
import { formatSalary } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";
import { Schema } from "effect";

import { salaryOf } from "../src/pay.ts";

const shown = (pay: readonly Salary[], ...currencies: readonly string[]) => {
  const salary = salaryOf(pay, currencies);
  return salary
    ? formatSalary(salary.min / 1000, salary.max / 1000, salary.currency)
    : "";
};

const flat = (max: number, currency = "USD"): Salary => ({
  currency,
  max,
  min: max,
});

const Amount = Schema.Literals([
  0, 6000, 8300, 12_000, 30_000, 60_000, 93_000, 120_000, 124_400, 300_000,
  1_400_000,
]);

describe("salaryOf", () => {
  it.prop(
    "keeps a range within four times its bottom, and reads a wider one as a range inside it that is not",
    {
      currency: Schema.Literals(["USD", "GBP", "VND"]),
      max: Amount,
      min: Amount,
    },
    ({ currency, max, min }) => {
      const bottom = Math.min(min, max);
      const top = Math.max(min, max);
      const salary = salaryOf([{ currency, max, min }], []);
      if (salary && top <= bottom * 4) {
        expect(salary).toStrictEqual({ currency, max: top, min: bottom });
      }
      if (salary) {
        expect(salary.min).toBeGreaterThanOrEqual(bottom);
        expect(salary.max).toBeLessThanOrEqual(top);
        expect(salary.max).toBeLessThanOrEqual(salary.min * 4);
      }
    }
  );

  it("reads a range with a digit lost from one end as the range nearer the pay most jobs offer", () => {
    expect(shown([{ currency: "USD", max: 124_400, min: 8300 }])).toBe(
      "$83–124k"
    );
    expect(shown([{ currency: "GBP", max: 1_400_000, min: 93_000 }])).toBe(
      "£93–140k"
    );
  });

  it("reads a range wider than a mistyped digit explains, or in money it cannot convert, as its top alone", () => {
    expect(shown([{ currency: "USD", max: 300_000, min: 50_000 }])).toBe(
      "$300k"
    );
    expect(shown([{ currency: "USD", max: 300_000, min: 12_000 }])).toBe(
      "$300k"
    );
    expect(shown([{ currency: "VND", max: 124_400, min: 8300 }])).toBe(
      "VND 124k"
    );
  });

  it("shows no pay below what a year of work pays anywhere, in dollars where it can tell", () => {
    expect(shown([flat(4999)])).toBe("");
    expect(shown([flat(5000)])).toBe("$5k");
    expect(shown([flat(100_000, "CLP")])).toBe("");
    expect(shown([flat(4999, "VND")])).toBe("");
    expect(shown([flat(5000, "VND")])).toBe("VND 5k");
  });

  it("shows no pay above what a year of work pays anyone", () => {
    expect(shown([flat(2_000_000)])).toBe("$2M");
    expect(shown([flat(2_000_001)])).toBe("");
    expect(shown([flat(200_000_000, "JPY")])).toBe("¥200M");
    expect(shown([flat(400_000_000, "JPY")])).toBe("");
  });

  it("keeps pay in a currency it cannot convert, however large", () => {
    expect(shown([flat(400_000_000, "VND")])).toBe("VND 400M");
  });

  it("shows the first pay a board states in the money of a country the posting is in", () => {
    const pay = [flat(160_000), flat(90_000, "GBP"), flat(110_000, "GBP")];
    expect(shown(pay, "GBP")).toBe("£90k");
    expect(shown(pay, "EUR", "GBP")).toBe("£90k");
    expect(shown(pay, "GBP", "USD")).toBe("$160k");
  });

  it("shows no pay when what a board states in one currency is worth many times what it states in another", () => {
    expect(shown([flat(500_000), flat(100_000, "EUR")])).toBe("$500k");
    expect(shown([flat(800_000), flat(100_000, "EUR")])).toBe("");
    expect(shown([flat(100_000, "EUR"), flat(800_000)], "EUR")).toBe("");
    expect(shown([flat(1_400_000), flat(230_000_000, "COP")], "MXN")).toBe("");
  });

  it("lets pay in one currency differ, and pay it cannot convert", () => {
    expect(shown([flat(140_000), flat(15_000)])).toBe("$140k");
    expect(shown([flat(160_000), flat(9_000_000_000, "VND")])).toBe("$160k");
    expect(shown([flat(140_000), flat(15_000), flat(100_000, "EUR")])).toBe(
      "$140k"
    );
  });

  it("shows the first pay a board states when none is in the money of the posting's countries", () => {
    const pay = [flat(160_000), flat(90_000, "GBP")];
    expect(shown(pay)).toBe("$160k");
    expect(shown(pay, "CHF")).toBe("$160k");
    expect(shown([flat(2000), flat(90_000, "GBP")])).toBe("£90k");
  });
});
