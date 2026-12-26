import { CONVERTIBLE } from "@portfolio/core/salary";

import { written } from "./ats/connector.ts";
import type { Pay } from "./ats/connector.ts";

export const SOME_DOLLAR = "$";

const CODES = "USD|CAD|AUD|NZD|SGD|EUR|GBP|CHF|INR";
const SIGN = String.raw`(?:(?:USD|CAD|AUD|NZD|SGD)\s?\$|(?:US|CA|AU|C|A|S)?\$|[€£₹]|(?:${CODES})\b)`;
const CODES_AFTER = CONVERTIBLE.join("|");
const PERIOD = "hour|hr|day|week|month|year|yr|annum|annual";
const NOT_A_COUNT_OF_TIME = String.raw`(?![\d.,]*\s?(?:${PERIOD})s\b)`;
const amount = (name: string) =>
  String.raw`(?<${name}>\d+(?:[,.]\d+)*)\s?(?<${name}Magnitude>[KkMm]\b)?`;

const HAS_MONEY = new RegExp(String.raw`${SIGN}\s?\d`, "u");
const RANGE = new RegExp(
  [
    String.raw`(?<sign>${SIGN})\s?${amount("low")}`,
    String.raw`(?:\s?(?:\/|per|an?)\s?(?:${PERIOD})\b)?(?:\s?(?:${CODES}))?`,
    String.raw`\s*(?:[-–—]|to\b|and\b)\s*`,
    String.raw`${SIGN}?\s?${amount("high")}${NOT_A_COUNT_OF_TIME}(?:\s?(?<code>${CODES_AFTER})\b)?`,
    String.raw`(?:\s?(?:\/|per|an?)?\s?(?<period>${PERIOD}))?`,
  ].join(""),
  "gu"
);
const DOLLAR_CODE = /^[A-Z]{3}(?=\s?\$)/u;

const OF_PAY =
  /\b(?:salar(?:y|ies)|pay|paid|compensation|remuneration|wages?|base|cash|earnings|ote|hourly|hour)\b/iu;
const NOT_OF_PAY =
  /\b(?:revenue|arr|acv|aum|raised|funding|deals?|quotas?|budgets?|contracts?|valuation|series [a-e]|stipends?|reimburse\w*|allowance|referral|sign-?on|bonus of|loans?|assets|transactions?|customers?|clients?)\b/iu;
const RATE = /\b(?:hourly|weekly|monthly)\b/iu;
const ON_TARGET = String.raw`(?:ote|on[- ]target)\b`;
const WHERE = new RegExp(
  String.raw`^\s*(?:annually|per year|\/year|yearly|USD|CAD)?\s*(?:\([^)$€£]*\)|(?:in|for|if) (?:(?!\b${ON_TARGET})[^.;]){0,60})`,
  "iu"
);
const NAMED_AFTER = new RegExp(
  String.raw`^\s*(?:uncapped )?(?:base|${ON_TARGET})\b`,
  "iu"
);
const BASE_WITHIN_A_TOTAL = new RegExp(
  String.raw`^.*\b${ON_TARGET}(?=.*\bbase\b(?!.*(?:\+|\b(?:and|plus)\b)))`,
  "iu"
);

const LONGEST_LABEL = 120;
const SHORTEST_LABEL = 3;

const codeOf = (
  { code, sign = "" }: Readonly<Record<string, string>>,
  lastCode: string | undefined
) =>
  code ??
  DOLLAR_CODE.exec(sign)?.[0] ??
  (sign === SOME_DOLLAR ? lastCode : undefined);

const labelled = (named: string, rest: string) => {
  const where = WHERE.exec(rest)?.[0] ?? "";
  return `${named.replace(BASE_WITHIN_A_TOTAL, "").trim()} ${where}`.trim();
};

const read = (
  groups: Readonly<Record<string, string>>,
  code: string | undefined,
  label: string
) => {
  const { period, sign } = groups;
  const [pay] = written({
    ...groups,
    code,
    period:
      period === "hr"
        ? "hour"
        : (period ?? RATE.exec(label)?.[0].toLowerCase()),
  });
  return pay && sign === SOME_DOLLAR && !code
    ? { ...pay, currency: SOME_DOLLAR }
    : pay;
};

export const describedPay = (description: string) => {
  const found: Pay[] = [];
  let heading = "";
  let headingHadPay = false;
  for (const line of description.split("\n")) {
    let end = 0;
    let code: string | undefined;
    let ofPay = headingHadPay;
    headingHadPay = false;
    const ranges = HAS_MONEY.test(line) ? line.matchAll(RANGE) : [];
    for (const { 0: range, groups = {}, index } of ranges) {
      const before = line.slice(end, index).slice(-LONGEST_LABEL).trim();
      const label =
        before.length < SHORTEST_LABEL ? `${heading} ${before}` : before;
      end = index + range.length;
      const rest = line.slice(end);
      const name = NAMED_AFTER.exec(rest)?.[0] ?? "";
      const named = `${label} ${name}`;
      ofPay ||= OF_PAY.test(`${heading} ${named} ${groups.period ?? ""}`);
      code = codeOf(groups, code);
      const pay =
        ofPay &&
        !NOT_OF_PAY.test(name ? before : label) &&
        read(groups, code, label);
      if (pay) {
        headingHadPay = true;
        found.push({ ...pay, label: labelled(named, rest) });
      }
    }
    heading = line.slice(0, LONGEST_LABEL);
  }
  return found;
};
