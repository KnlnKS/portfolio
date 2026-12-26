import { describe, expect, it } from "@effect/vitest";

import { describedPay } from "../src/described-pay.ts";
import { salaryOf } from "../src/pay.ts";

const shown = (...lines: readonly string[]) => {
  const salary = salaryOf(describedPay(lines.join("\n")), {
    currencies: ["USD"],
    places: [],
  });
  return salary && `${salary.min}-${salary.max}`;
};

const ranges = (...lines: readonly string[]) =>
  describedPay(lines.join("\n")).map(
    ({ currency, max, min }) => `${currency} ${min}-${max}`
  );

describe("describedPay", () => {
  it("reads a range however it is written", () => {
    expect(
      [
        "The base salary range for this role is $92-116k.",
        "Salary: €54.000 – €68.000 gross/year",
        "Pay: USD $145,000.00 to $165,000.00",
        "Hourly pay is $20 - $30/hr",
        "Monthly base pay: £4,000-£5,000",
        "Pay: $153,000 - $213,000 CAD",
        "Pay: $100,000/year - $150,000/year",
      ].flatMap((line) => ranges(line))
    ).toStrictEqual([
      "$ 92000-116000",
      "EUR 54000-68000",
      "USD 145000-165000",
      "$ 41600-62400",
      "GBP 48000-60000",
      "CAD 153000-213000",
      "$ 100000-150000",
    ]);
  });

  it("reads the ranges listed under a line about pay", () => {
    expect(
      ranges(
        "Pay range:",
        "Level 1: $105,000 - $145,000",
        "Level 2: $120,000 - $175,000",
        "We work with brands",
        "Level 3: $1,000,000 - $2,000,000"
      )
    ).toStrictEqual(["$ 105000-145000", "$ 120000-175000"]);
  });

  it("leaves out money that is not pay", () => {
    expect(
      ranges(
        "Close deals of $100,000 - $400,000",
        "Our base of customers spends $50,000 - $90,000",
        "Compensation includes a stipend of $1,000 - $2,000"
      )
    ).toStrictEqual([]);
  });

  it("does not read a count of weeks, months or years as the top of a range", () => {
    expect(
      ranges(
        "Competitive salary",
        "Relocation support: up to €2,500 and 4 weeks of accommodation",
        "Paid leave: $1,000 and 12 months off"
      )
    ).toStrictEqual([]);
    expect(ranges("Base pay: $2,000 and 10 days of training")).toStrictEqual([
      "$ 2000-2000",
    ]);
    expect(
      ranges("Relocation is paid. The base pay is $20 - $30 an hour")
    ).toStrictEqual(["$ 41600-62400"]);
  });

  it("reads the currency written after a range over the dollar sign before it", () => {
    expect(
      ranges(
        "Compensation: $360,000 - $540,000 MXN annually",
        "Base salary: $43,500 - $45,000 PLN gross per month"
      )
    ).toStrictEqual(["MXN 360000-540000", "PLN 43500-45000"]);
    expect(
      ranges(
        "Pay: $264,000 - $351,000 MXN annually ($22,000 - $29,250 monthly)",
        "Pay in Denver: $100,000 - $120,000"
      )
    ).toStrictEqual([
      "MXN 264000-351000",
      "MXN 264000-351000",
      "$ 100000-120000",
    ]);
  });

  it("tells base pay from what commission brings it to, on whichever side of the range it is named", () => {
    expect(
      [
        "Our salary is $130,000 - $140,000 base per year $260,000 - $280,000 OTE.",
        "The pay range is $130,000 - $140,000 USD Base ($260,000 - $280,000 OTE).",
        "$260,000 - $280,000 OTE ($130,000 - $140,000 base salary depending on experience)",
        "Salary: $130,000 - $140,000 (OTE $260,000 - $280,000)",
        "Salary: $130,000 - $140,000 ($260,000 - $280,000 uncapped OTE)",
        "Salary: $130,000 - $140,000 and eligible for $260,000 - $280,000 on-target-earnings (OTE).",
        "Pay: $260,000 - $280,000 USD per year (on-target earnings), $130,000 - $140,000 base",
        "Salary: $260K-280k OTE potential total on target earnings ($130K-$140k base + commission)",
        "The On-Target Earnings (OTE) range is $260,000 - $280,000. The total OTE includes a base salary range of $130,000 - $140,000",
        "The base wage is $130,000 - $140,000 in our Austin office, and competitive On-Target Earnings, inclusive of incentive compensation, of *$260,000 - $280,000.",
      ].map((line) => shown(line))
    ).toStrictEqual(Array.from({ length: 10 }, () => "130000-140000"));
  });

  it("reads a range that only the word after it says is pay", () => {
    expect(
      [
        "$130,000 - $140,000 base and $260,000 - $280,000 USD OTE, based on experience",
        "$130k - $140k base + commission ($260k - $280k OTE)",
        "San Francisco, CA • $130K – $140K base",
      ].map((line) => shown(line))
    ).toStrictEqual(Array.from({ length: 3 }, () => "130000-140000"));
    expect(
      shown(
        "Wellness and learning stipends",
        "$130,000 - $140,000 base and $260,000 - $280,000 OTE"
      )
    ).toBe("130000-140000");
    expect(
      ranges(
        "Grow accounts of $130,000 - $140,000 based on usage",
        "Close deals of $130,000 - $140,000 base value"
      )
    ).toStrictEqual([]);
  });

  it("keeps a total that names the base pay in it a total", () => {
    expect(
      shown(
        "Salary: $130,000 - $140,000",
        "OTE (base salary + commission): $260,000 - $280,000"
      )
    ).toBe("130000-140000");
    expect(shown("Salary range: $260,000 - $280,000 OTE")).toBe(
      "260000-280000"
    );
  });

  it("reads a range whose currency is written on one side only, or after the figures", () => {
    expect(
      [
        "Salary Range: 65,000 to $75,000 in base salary",
        "Base Pay Range: 110,015 - $142,877",
        "Base pay range: 141,807.00 - 212,710.00 USD Annual",
        "The pay range for this role is: 21 - 25 USD per hour",
        "Salary range: 83 000 and 125 000PLN",
        "Annual base salary: 285 000,00 - 357 000,00 PLN gross",
        "Base salary range: 248,000zł - 372,000zł",
        "Base salary range: €49.770,00 - €62.230,00",
        "Salary range: SEK 760,000 - SEK 1,240,000",
        "Salary range: PLN 260,400 - 352,200 PLN",
        "OTE range: ¥30,117,000-36,810,000",
        "The base pay ranges from $174,000/year in our lowest geographic market up to $299,000/year in our highest",
        "Pay range starting at $24 hr - $27 hr",
        "We offer a pay range of $60,000 -- $90,000",
        "Base salary: 65,000 EUR to 75,000",
        "The base salary range for this role is $175,000 - up to $240,000",
        "Base salary range for this role is $123,000 $160,000 + equity",
      ].flatMap((line) => ranges(line))
    ).toStrictEqual([
      "$ 65000-75000",
      "$ 110015-142877",
      "USD 141807-212710",
      "USD 43680-52000",
      "PLN 83000-125000",
      "PLN 285000-357000",
      "PLN 248000-372000",
      "EUR 49770-62230",
      "SEK 760000-1240000",
      "PLN 260400-352200",
      "JPY 30117000-36810000",
      "$ 174000-299000",
      "$ 49920-56160",
      "$ 60000-90000",
      "EUR 65000-75000",
      "$ 175000-240000",
      "$ 123000-160000",
    ]);
  });

  it("reads no range from numbers that are not money", () => {
    expect(
      ranges(
        "Salary depends on 3 - 5 years of experience",
        "Pay grade 4 - $180,000 - $220,000",
        "Compensation: 401k and $1,000 a year for learning"
      )
    ).toStrictEqual(["$ 180000-220000"]);
  });

  it("reads one figure stated as the pay when no range is", () => {
    expect(
      [
        "The base salary for this role is $115,905.50",
        "Compensation: Starting at $140,000 USD base salary",
        "Pay: up to $90/hr",
        "Miami, FL: $15.80 per hour",
        "Hourly Rate: $24.75",
        "£34,000 per year",
        "The salary range is estimated to be $8,500/month",
        "Base salary of 95,000,000 COP",
      ].flatMap((line) => ranges(line))
    ).toStrictEqual([
      "$ 115905.5-115905.5",
      "USD 140000-140000",
      "$ 187200-187200",
      "$ 32864-32864",
      "$ 51480-51480",
      "GBP 34000-34000",
      "$ 102000-102000",
      "COP 95000000-95000000",
    ]);
    expect(
      ranges("Base salary: $150,000 - $180,000", "Hourly rate: $90")
    ).toStrictEqual(["$ 150000-180000"]);
  });

  it("reads no pay from one figure that is a perk, a bonus, a budget or a piece rate", () => {
    expect(
      ranges(
        "Fertility coverage (up to $10,000 per year)",
        "We match your eligible pay up to $2,000 annually",
        "Competitive salary plus a $25,000 bonus",
        "Our team is paid well: experience managing $150k+ monthly spend",
        "HRA (up to $10,000 per year)",
        "Compensation: $75 gift card",
        "Compensation: $50 per session",
        "Lunches compensation: EUR 12 for every day in the office",
        "Pay is competitive, and top performers earn up to $160,000",
        "Compensation: we manage $190 billion of it",
        "Pay for level 5"
      )
    ).toStrictEqual([]);
  });

  it("labels a range with the words around it, which name its place", () => {
    expect(
      describedPay(
        "Salary in Denver is $100,000 - $120,000, and $130,000 - $150,000 (New York)"
      ).map(({ label }) => label)
    ).toStrictEqual(["Salary in Denver is", ", and (New York)"]);
  });
});
