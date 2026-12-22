import { describe, expect, it } from "@effect/vitest";

import { describedPay } from "../src/described-pay.ts";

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

  it("labels a range with the words around it, which name its place", () => {
    expect(
      describedPay(
        "Salary in Denver is $100,000 - $120,000, and $130,000 - $150,000 (New York)"
      ).map(({ label }) => label)
    ).toStrictEqual(["Salary in Denver is", ", and (New York)"]);
  });
});
