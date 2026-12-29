import { describe, expect, it } from "@effect/vitest";

import { annual, statedPay, written } from "../src/ats/stated-pay.ts";

const top = (...stated: Parameters<typeof annual>) => annual(...stated)[0]?.max;

describe("annual", () => {
  it("turns pay by the hour, week or month into pay by the year, however the board spells it", () => {
    expect(annual(50, 60, "usd", "per-hour-wage")).toStrictEqual([
      { currency: "USD", kind: "hourly", max: 124_800, min: 104_000 },
    ]);
    expect(top(1000, 2000, "EUR", "WEEKLY")).toBe(104_000);
    expect(top(5000, 6000, "GBP", "1 MONTH")).toBe(72_000);
    expect(top(85, 85, "USD", "Hourly PhD Pay")).toBe(176_800);
    expect(top(90_000, 120_000, "USD", "1 YEAR")).toBe(120_000);
  });

  it("takes a rate that would come to more than any rate pays as a year's pay", () => {
    expect(annual(251_000, 310_000, "USD", "Hourly PhD Pay")).toStrictEqual([
      { currency: "USD", kind: "yearly", max: 310_000, min: 251_000 },
    ]);
    expect(top(140_000, 180_000, "USD", "per-month-salary")).toBe(180_000);
    expect(top(240, 240, "USD", "1 HOUR")).toBe(499_200);
    expect(top(241, 241, "USD", "1 HOUR")).toBe(241);
    expect(top(50_000, 50_000, "BRL", "1 MONTH")).toBe(600_000);
    expect(top(100_000, 120_000, "PKR", "per-month-salary")).toBe(1_440_000);
  });

  it("takes a figure too small for a year, with no period named, as an hour's pay", () => {
    expect(top(23, 25, "USD", "1 YEAR")).toBe(52_000);
    expect(top(99, 99, "USD")).toBe(205_920);
    expect(top(100, 100, "USD", "Pay Range")).toBe(100);
  });

  it("keeps a fixed amount distinct from a ceiling", () => {
    const flat = [
      { currency: "USD", kind: "yearly", max: 90_000, min: 90_000 },
    ];
    expect(statedPay("$90K")).toStrictEqual(flat);
    expect(statedPay("Up to $90K")).toMatchObject([{ min: 0, max: 90_000 }]);
    for (const min of [null, 0]) {
      expect(annual(min, 90_000, "USD")).toMatchObject([
        { min: 0, max: 90_000 },
      ]);
    }
    expect(annual(90_000, undefined, "USD")).toStrictEqual(flat);
  });

  it("reads pay stated in thousands or millions, by a sign or a code, with a short low end in the high end's units", () => {
    expect(
      [
        "$100K - $220K",
        "$130 - $200K",
        "$130K - $160K CAD",
        "₹1.8M - ₹3M INR",
        "€3K - €7K EUR / monthly",
        "$30 - $55 / hourly",
        "$72000 - $120K",
        "$750 - $2.5K / monthly",
        "$150,000K - $180,000K",
      ].map(statedPay)
    ).toStrictEqual([
      [{ currency: "USD", kind: "yearly", max: 220_000, min: 100_000 }],
      [{ currency: "USD", kind: "yearly", max: 200_000, min: 130_000 }],
      [{ currency: "CAD", kind: "yearly", max: 160_000, min: 130_000 }],
      [{ currency: "INR", kind: "yearly", max: 3_000_000, min: 1_800_000 }],
      [{ currency: "EUR", kind: "yearly", max: 84_000, min: 36_000 }],
      [{ currency: "USD", kind: "hourly", max: 114_400, min: 62_400 }],
      [{ currency: "USD", kind: "yearly", max: 120_000, min: 72_000 }],
      [{ currency: "USD", kind: "yearly", max: 30_000, min: 9000 }],
      [{ currency: "USD", kind: "yearly", max: 180_000, min: 150_000 }],
    ]);
  });

  it("reads cents after a comma, and no pay from separators that contradict each other", () => {
    expect(
      written({ high: "62.230,50", low: "49.770,25", sign: "€" })
    ).toStrictEqual([
      { currency: "EUR", kind: "yearly", max: 62_230.5, min: 49_770.25 },
    ]);
    expect(
      written({ high: "277,3275.50", low: "213,000", sign: "$" })
    ).toStrictEqual([]);
    expect(
      written({ high: "277,000", low: "213,3275.50", sign: "$" })
    ).toStrictEqual([]);
  });

  it("reads a board's range of a few hundred as thousands, but no rate, single figure or range from the text", () => {
    const thousands = [
      { currency: "USD", kind: "yearly", max: 350_000, min: 230_000 },
    ];
    expect(annual(230, 350, "USD", "1 YEAR")).toStrictEqual(thousands);
    expect(statedPay("$230 - $350")).toStrictEqual(thousands);
    expect(top(600, 600, "USD")).toBe(600);
    expect(top(1, 100, "USD")).toBe(100);
    expect(top(150, 180, "USD", "1 HOUR")).toBe(374_400);
    expect(written({ high: "350", low: "230", sign: "$" })[0]?.max).toBe(350);
  });

  it("has no salary without a currency or an amount", () => {
    expect(annual(80_000, 90_000, null)).toStrictEqual([]);
    expect(annual(0, 0, "USD")).toStrictEqual([]);
    expect(annual(null, null, "USD")).toStrictEqual([]);
  });
});
