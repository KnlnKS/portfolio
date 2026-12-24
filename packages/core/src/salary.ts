import { Schema } from "effect";

export const Salary = Schema.Struct({
  currency: Schema.String,
  max: Schema.Number,
  min: Schema.Number,
});
export type Salary = typeof Salary.Type;

export const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  CAD: "CA$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
  JPY: "¥",
  USD: "$",
};

const USD_RATES: Readonly<Record<string, number>> = {
  AED: 0.27,
  ARS: 0.0006,
  AUD: 0.66,
  BRL: 0.18,
  CAD: 0.73,
  CHF: 1.13,
  CLP: 0.00098,
  CNY: 0.14,
  COP: 0.00029,
  CRC: 0.0022,
  CZK: 0.043,
  DKK: 0.145,
  EUR: 1.08,
  GBP: 1.27,
  HKD: 0.128,
  HUF: 0.0029,
  ILS: 0.27,
  INR: 0.012,
  JPY: 0.0067,
  KHR: 0.00024,
  KRW: 0.00073,
  MXN: 0.055,
  NOK: 0.094,
  NZD: 0.6,
  PHP: 0.0156,
  PKR: 0.0036,
  PLN: 0.25,
  RON: 0.2,
  SAR: 0.267,
  SEK: 0.095,
  SGD: 0.75,
  TWD: 0.03,
  USD: 1,
  ZAR: 0.055,
};

export const CONVERTIBLE = Object.keys(USD_RATES);

export const usdRate = (currency: string) => USD_RATES[currency] ?? 0;

const compact = (thousands: number) =>
  thousands >= 1000
    ? `${Number((thousands / 1000).toFixed(1))}M`
    : `${Math.round(thousands)}k`;

export const formatSalary = (min: number, max: number, currency: string) => {
  const high = max || min;
  if (high <= 0) {
    return "";
  }
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const low = min || high;
  if (low === high) {
    return `${symbol}${compact(high)}`;
  }
  const [from, to] = [compact(low), compact(high)];
  return from.at(-1) === to.at(-1)
    ? `${symbol}${from.slice(0, -1)}–${to}`
    : `${symbol}${from}–${to}`;
};
