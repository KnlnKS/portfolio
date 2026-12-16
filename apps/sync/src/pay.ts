import { usdRate } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";

const LOWEST_ANNUAL_PAY = 5000;
const HIGHEST_ANNUAL_PAY_USD = 2_000_000;
const MOST_CURRENCIES_DIFFER = 6;
const MEDIAN_PAY_USD = 180_000;
const MOST_A_RANGE_SPANS = 4;
const MOST_A_MISTYPED_RANGE_SPANS = 2;
const A_DIGIT = 10;

const worth = ({ currency, max }: Salary) => max * usdRate(currency);

const offMedian = ({ currency, max, min }: Salary) =>
  Math.abs(
    Math.log((Math.sqrt(min * max) * usdRate(currency)) / MEDIAN_PAY_USD)
  );

const repaired = (pay: Salary): Salary => {
  const min = Math.min(pay.min, pay.max);
  const max = Math.max(pay.min, pay.max);
  if (max <= min * MOST_A_RANGE_SPANS) {
    return { ...pay, max, min };
  }
  const lostADigit = { ...pay, max, min: min * A_DIGIT };
  const gainedADigit = { ...pay, max: max / A_DIGIT, min };
  const mistyped =
    usdRate(pay.currency) > 0 &&
    lostADigit.min <= max &&
    max <= lostADigit.min * MOST_A_MISTYPED_RANGE_SPANS;
  if (!mistyped) {
    return { ...pay, max, min: max };
  }
  return offMedian(lostADigit) <= offMedian(gainedADigit)
    ? lostADigit
    : gainedADigit;
};

const isAYearsPay = (pay: Salary) =>
  usdRate(pay.currency) > 0
    ? worth(pay) >= LOWEST_ANNUAL_PAY && worth(pay) <= HIGHEST_ANNUAL_PAY_USD
    : pay.max >= LOWEST_ANNUAL_PAY;

const agreeing = (pay: readonly Salary[]) => {
  const tops = new Map<string, number>();
  for (const one of pay.filter((each) => worth(each) > 0)) {
    tops.set(one.currency, Math.max(tops.get(one.currency) ?? 0, worth(one)));
  }
  const highest = Math.max(...tops.values());
  const lowest = Math.min(...tops.values());
  return highest > lowest * MOST_CURRENCIES_DIFFER ? [] : pay;
};

export const salaryOf = (
  stated: readonly Salary[],
  currencies: readonly string[]
) => {
  const pay = agreeing(stated.map(repaired).filter(isAYearsPay));
  return (
    pay.find(({ currency }) => currencies.includes(currency)) ?? pay[0] ?? null
  );
};
