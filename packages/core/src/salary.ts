import { Schema } from "effect";

/** An annualised range in whole currency units. */
export const Salary = Schema.Struct({
  currency: Schema.String,
  max: Schema.Number,
  min: Schema.Number,
});
export type Salary = typeof Salary.Type;

const SYMBOLS: Readonly<Record<string, string>> = {
  CAD: "CA$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  JPY: "¥",
  USD: "$",
};

// Rough conversion to USD, only used to compare salaries across currencies.
const USD_RATES: Readonly<Record<string, number>> = {
  AED: 0.27,
  AUD: 0.66,
  BRL: 0.18,
  CAD: 0.73,
  CHF: 1.13,
  CNY: 0.14,
  CZK: 0.043,
  DKK: 0.145,
  EUR: 1.08,
  GBP: 1.27,
  HKD: 0.128,
  ILS: 0.27,
  INR: 0.012,
  JPY: 0.0067,
  KRW: 0.00073,
  MXN: 0.055,
  NOK: 0.094,
  NZD: 0.6,
  PLN: 0.25,
  SEK: 0.095,
  SGD: 0.75,
  USD: 1,
  ZAR: 0.055,
};

export const usdRate = (currency: string) => USD_RATES[currency] ?? 0;

const compact = (thousands: number) =>
  thousands >= 1000
    ? `${Number((thousands / 1000).toFixed(1))}M`
    : `${Math.round(thousands)}k`;

/** Formats an annual range given in thousands, e.g. `$180–240k`. */
export const formatSalary = (min: number, max: number, currency: string) => {
  const high = max || min;
  if (high <= 0) {
    return "";
  }
  const symbol = SYMBOLS[currency] ?? `${currency} `;
  const low = min || high;
  if (low === high) {
    return `${symbol}${compact(high)}`;
  }
  const [from, to] = [compact(low), compact(high)];
  return from.at(-1) === to.at(-1)
    ? `${symbol}${from.slice(0, -1)}–${to}`
    : `${symbol}${from}–${to}`;
};
