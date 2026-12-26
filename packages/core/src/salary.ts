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
  AED: 0.272,
  ARS: 0.000614,
  AUD: 0.652,
  BRL: 0.177,
  CAD: 0.697,
  CHF: 1.16,
  CLP: 0.000986,
  CNY: 0.15,
  COP: 0.000292,
  CRC: 0.00226,
  CZK: 0.0437,
  DKK: 0.143,
  EUR: 1.07,
  GBP: 1.28,
  HKD: 0.128,
  HUF: 0.00292,
  ILS: 0.303,
  INR: 0.0108,
  JPY: 0.00618,
  KHR: 0.000245,
  KRW: 0.000749,
  MXN: 0.0503,
  NOK: 0.1,
  NZD: 0.539,
  PHP: 0.0156,
  PKR: 0.00362,
  PLN: 0.242,
  RON: 0.2,
  SAR: 0.267,
  SEK: 0.0953,
  SGD: 0.77,
  TWD: 0.0303,
  USD: 1,
  ZAR: 0.0564,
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
