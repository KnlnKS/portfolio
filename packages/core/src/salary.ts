import { Schema } from "effect";

const PayKind = Schema.Literals([
  "yearly",
  "onTarget",
  "baseOrTarget",
  "total",
  "hourly",
  "casual",
]);
type PayKind = typeof PayKind.Type;

export const Salary = Schema.Struct({
  currency: Schema.String,
  kind: PayKind,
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
  ISK: 0.00784,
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

const THOUSAND = 1000;
const MILLION = 1_000_000;
export const HOURS_A_YEAR = 2080;
const CENTS = 100;

const SUFFIX: Record<PayKind, string> = {
  baseOrTarget: " base or OTE",
  casual: "/hr",
  hourly: "/hr",
  onTarget: " OTE",
  total: " total",
  yearly: "",
};

export const minimumUsd = (salary: Salary | null) =>
  salary && (salary.kind === "hourly" || salary.kind === "yearly")
    ? Math.floor(salary.min * usdRate(salary.currency))
    : 0;

const compact = (annual: number) =>
  annual >= MILLION
    ? `${Number((annual / MILLION).toFixed(1))}M`
    : `${Math.floor(annual / THOUSAND)}k`;

const rate = (annual: number) => {
  const cents = Math.round((annual * CENTS) / HOURS_A_YEAR);
  return cents % CENTS === 0 ? `${cents / CENTS}` : (cents / CENTS).toFixed(2);
};

const between = (from: string, to: string) => {
  if (from === to) {
    return to;
  }
  return from.at(-1) === to.at(-1) && /\D$/u.test(to)
    ? `${from.slice(0, -1)}–${to}`
    : `${from}–${to}`;
};

export const formatSalary = (salary: Salary | null) => {
  if (!salary || (salary.max || salary.min) <= 0) {
    return "";
  }
  const { currency, kind, min, max } = salary;
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const format = kind === "hourly" || kind === "casual" ? rate : compact;
  const amount = between(format(min || max), format(max || min));
  return `${min ? "" : "Up to "}${symbol}${amount}${SUFFIX[kind]}`;
};
