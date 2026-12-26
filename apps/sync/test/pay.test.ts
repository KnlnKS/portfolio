import { describe, expect, it } from "@effect/vitest";
import type { Place } from "@portfolio/core/places";
import { formatSalary, stepsOf } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";
import { Schema } from "effect";

import type { Pay } from "../src/ats/connector.ts";
import { SOME_DOLLAR } from "../src/described-pay.ts";
import { casually, salaryOf } from "../src/pay.ts";

const shownAt = (
  pay: readonly Pay[],
  places: readonly Place[],
  ...currencies: readonly string[]
) => {
  const salary = salaryOf(pay, { currencies, places });
  return salary
    ? formatSalary(
        stepsOf(salary, salary.min),
        stepsOf(salary, salary.max),
        salary
      )
    : "";
};

const shown = (pay: readonly Pay[], ...currencies: readonly string[]) =>
  shownAt(pay, [], ...currencies);

const labelled = (label: string, min: number, max: number): Pay => ({
  currency: "USD",
  kind: "yearly",
  label,
  max: max * 1000,
  min: min * 1000,
});

const NEW_YORK: Place = [
  "North America",
  "United States",
  "New York",
  "New York, NY",
];
const DENVER: Place = [
  "North America",
  "United States",
  "Colorado",
  "Denver, CO",
];
const UNITED_STATES: Place = ["North America", "United States"];
const FLORIDA = [...UNITED_STATES, "Florida"];
const TEXAS = [...UNITED_STATES, "Texas"];

const flat = (max: number, currency = "USD"): Salary => ({
  currency,
  kind: "yearly",
  max,
  min: max,
});

const Amount = Schema.Literals([
  0, 6000, 8300, 12_000, 30_000, 60_000, 93_000, 120_000, 124_400, 300_000,
  1_400_000,
]);

describe("salaryOf", () => {
  it.prop(
    "keeps a range within four times its bottom, and reads a wider one as it stands or as a range inside it that is not",
    {
      currency: Schema.Literals(["USD", "GBP", "VND"]),
      max: Amount,
      min: Amount,
    },
    ({ currency, max, min }) => {
      const bottom = Math.min(min, max);
      const top = Math.max(min, max);
      const salary = salaryOf([{ currency, kind: "yearly", max, min }], {
        currencies: [],
        places: [],
      });
      if (salary && top <= bottom * 4) {
        expect(salary).toStrictEqual({
          currency,
          kind: "yearly",
          max: top,
          min: bottom,
        });
      }
      if (salary) {
        expect(salary.min).toBeGreaterThanOrEqual(bottom);
        expect(salary.max).toBeLessThanOrEqual(top);
        expect(
          salary.max <= salary.min * 4 ||
            (salary.min === bottom && salary.max === top)
        ).toBe(true);
      }
    }
  );

  it("reads a range with a digit lost from one end as the range nearer the pay most jobs offer", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 124_400, min: 8300 }])
    ).toBe("$83–124k");
    expect(
      shown([{ currency: "GBP", kind: "yearly", max: 1_400_000, min: 93_000 }])
    ).toBe("£93–140k");
  });

  it("reads a bottom with its thousands left off as thousands", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 210_000, min: 134 }])
    ).toBe("$134–210k");
    expect(
      shown([{ currency: "VND", kind: "yearly", max: 90_000, min: 70 }])
    ).toBe("VND 70–90k");
  });

  it("keeps a range wider than a mistyped digit explains when its bottom is a year's pay", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 1_000_000, min: 200_000 }])
    ).toBe("$200k–1M");
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 350_000, min: 35_000 }])
    ).toBe("$35–350k");
  });

  it("reads such a range as its top alone when its bottom is no year's pay, or in money it cannot convert", () => {
    expect(
      shown([{ currency: "USD", kind: "yearly", max: 100_000, min: 1200 }])
    ).toBe("$100k");
    expect(
      shown([{ currency: "VND", kind: "yearly", max: 124_400, min: 8300 }])
    ).toBe("VND 124k");
  });

  it("shows no pay below what a year of work pays anywhere, in dollars where it can tell", () => {
    expect(shown([flat(4999)])).toBe("");
    expect(shown([flat(5000)])).toBe("$5k");
    expect(shown([flat(100_000, "CLP")])).toBe("");
    expect(shown([flat(4999, "VND")])).toBe("");
    expect(shown([flat(5000, "VND")])).toBe("VND 5k");
  });

  it("shows a year's pay in India that would be too low elsewhere", () => {
    expect(shown([flat(300_000, "INR")])).toBe("₹300k");
    expect(shown([flat(200_000, "INR")])).toBe("");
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

  it("shows the pay a board states in the money of a country the posting is in, from the lowest to the highest", () => {
    const pay = [flat(160_000), flat(90_000, "GBP"), flat(110_000, "GBP")];
    expect(shown(pay, "GBP")).toBe("£90–110k");
    expect(shown(pay, "EUR", "GBP")).toBe("£90–110k");
    expect(shown(pay, "GBP", "USD")).toBe("$160k");
  });

  it("shows the ranges that name a place the posting is in, and every range when none does", () => {
    const zones = [
      labelled("Zone 1 (San Francisco; New York, NY)", 180, 220),
      labelled("Zone 2 (Denver, CO)", 160, 190),
      labelled("US outside of New York and Denver", 140, 170),
    ];
    expect(shownAt(zones, [NEW_YORK], "USD")).toBe("$180–220k");
    expect(shownAt(zones, [DENVER], "USD")).toBe("$160–190k");
    expect(shownAt(zones, [DENVER, NEW_YORK], "USD")).toBe("$160–220k");
    expect(
      shownAt(
        [labelled("Zone A", 180, 220), labelled("Zone B", 140, 170)],
        [NEW_YORK]
      )
    ).toBe("$140–220k");
    expect(
      shownAt(
        [labelled("Seattle", 150, 180), labelled("US", 120, 160)],
        [UNITED_STATES]
      )
    ).toBe("$120–160k");
    expect(
      shownAt(
        [labelled("SF", 150, 180), labelled("All other US offices", 120, 160)],
        [UNITED_STATES]
      )
    ).toBe("$120–180k");
  });

  it.each([
    ["Malmö", "Malm", ["Europe", "Sweden", "", "Malmö"]],
    ["ADK (Complexe", "Complex", ["Africa", "Mali", "", "ADK (Complexe"]],
    ["St Petersburg", "St Paul", [...FLORIDA, "St. Petersburg, FL"]],
    ["Allen", "McAllen", [...TEXAS, "Allen, TX"]],
    ["Allen", "Allentown", [...TEXAS, "Allen, TX"]],
    ["TX, FL", "CO", [...TEXAS, "Allen, TX"]],
    ["NYC", "SF", NEW_YORK],
  ])(
    "takes the range for %j over the one for %j in %j",
    (here, other, place) => {
      const pay = [labelled(other, 80, 90), labelled(here, 50, 60)];
      expect(shownAt(pay, [place])).toBe("$50–60k");
    }
  );

  it("shows base pay where a board also states what bonuses or equity bring it to", () => {
    const base = labelled("Base Salary", 130, 160);
    expect(
      shown([labelled("Total Compensation (base and equity)", 170, 210), base])
    ).toBe("$130–160k");
    expect(shown([base, labelled("On-target earnings", 200, 250)])).toBe(
      "$130–160k"
    );
  });

  it("says so when a year's pay is what meeting a target would bring", () => {
    expect(
      [
        [labelled("Total Targeted Cash", 200, 250)],
        [labelled("Annual OTE Salary", 200, 250)],
        [labelled("On-target earnings or base salary", 200, 250)],
        [labelled("Total compensation", 200, 250)],
      ].map((pay) => shown(pay))
    ).toStrictEqual([
      "$200–250k OTE",
      "$200–250k OTE",
      "$200–250k",
      "$200–250k",
    ]);
  });

  it("reads a year's pay too low for the country it is in as a month's", () => {
    expect(shown([flat(5000, "EUR")], "EUR")).toBe("€60k");
    expect(shown([flat(15_000, "EUR")], "EUR")).toBe("€15k");
    expect(shown([flat(8000)], "PHP")).toBe("$8k");
    expect(shown([flat(1000)], "USD")).toBe("");
  });

  it("reads a dollar sign alone as the dollar of the posting's country", () => {
    const pay = [flat(120_000, SOME_DOLLAR)];
    expect(shown(pay, "CAD")).toBe("CA$120k");
    expect(shown(pay, "EUR")).toBe("$120k");
  });

  it("reads a dollar sign alone in Mexico as pesos once it is too much to be dollars", () => {
    const pay = [flat(340_000, SOME_DOLLAR)];
    expect(shown(pay, "MXN")).toBe("MXN 340k");
    expect(shown(pay, "MXN", "USD")).toBe("$340k");
    expect(shown(pay, "EUR")).toBe("$340k");
    expect(shown([flat(249_999, SOME_DOLLAR)], "MXN")).toBe("$250k");
  });

  it("reads a million or more dollars as the money of the posting's own country", () => {
    const million = { ...flat(1_500_000), min: 1_000_000 };
    expect(shown([million], "INR")).toBe("₹1–1.5M");
    expect(shown([million], "INR", "USD")).toBe("$1–1.5M");
    expect(shown([million])).toBe("$1–1.5M");
    expect(shown([{ ...million, max: 999_000 }], "INR")).toBe("$999k–1M");
  });

  it("shows no pay when what a board states in one currency is worth many times what it states in another", () => {
    expect(shown([flat(500_000), flat(100_000, "EUR")])).toBe("$500k");
    expect(shown([flat(800_000), flat(100_000, "EUR")])).toBe("");
    expect(shown([flat(100_000, "EUR"), flat(800_000)], "EUR")).toBe("");
    expect(shown([flat(1_400_000), flat(230_000_000, "COP")])).toBe("");
  });

  it("lets pay in one currency differ, and pay it cannot convert", () => {
    expect(shown([flat(140_000), flat(15_000)])).toBe("$140k");
    expect(shown([flat(160_000), flat(9_000_000_000, "VND")])).toBe("$160k");
    expect(shown([flat(140_000), flat(15_000), flat(100_000, "EUR")])).toBe(
      "$140k"
    );
  });

  it("shows the first currency a board states when none is the money of the posting's countries", () => {
    const pay = [flat(160_000), flat(90_000, "GBP")];
    expect(shown(pay)).toBe("$160k");
    expect(shown(pay, "CHF")).toBe("$160k");
    expect(shown([flat(2000), flat(90_000, "GBP")])).toBe("£90k");
  });
});

describe("casually", () => {
  it("takes an hour's pay for less than a year's work as a rate alone, wherever the posting says so", () => {
    const hourly: Pay = { ...flat(104_000), kind: "hourly" };
    const kindOf = (title: string, description = "", pay = hourly) =>
      casually([pay], title, description)[0]?.kind;
    expect([
      kindOf("Nurse Practitioner - PRN"),
      kindOf("Seasonal Retail Associate"),
      kindOf("Therapist (1099)"),
      kindOf("Behavior Technician", "Job Type: Part-time"),
      kindOf("Showing Agent", "This is a 1099 position."),
      kindOf("Doula", "", { ...hourly, label: "Independent Contractor" }),
    ]).toStrictEqual(Array.from({ length: 6 }, () => "casual"));
    expect([
      kindOf("Machinist"),
      kindOf("Contracts Manager"),
      kindOf("Therapist, Full-time or Part-time"),
      kindOf("Nurse", "Employment type: part-time or full-time"),
      kindOf("Recruiter (Contract)", "", flat(104_000)),
    ]).toStrictEqual(["hourly", "hourly", "hourly", "hourly", "yearly"]);
  });
});
