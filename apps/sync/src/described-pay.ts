import { written } from "./ats/connector.ts";
import type { Pay } from "./ats/connector.ts";

export const SOME_DOLLAR = "$";

const CODES = "USD|CAD|AUD|NZD|SGD|EUR|GBP|CHF|INR";
const SIGN = String.raw`(?:(?:USD|CAD|AUD|NZD|SGD)\s?\$|(?:US|CA|AU|C|A|S)?\$|[€£₹]|(?:${CODES})\b)`;
const PERIOD = "hour|hr|day|week|month|year|yr|annum|annual";
const amount = (name: string) =>
  String.raw`(?<${name}>\d+(?:[,.]\d+)*)\s?(?<${name}Magnitude>[KkMm]\b)?`;

const HAS_MONEY = new RegExp(String.raw`${SIGN}\s?\d`, "u");
const RANGE = new RegExp(
  [
    String.raw`(?<sign>${SIGN})\s?${amount("low")}`,
    String.raw`(?:\s?(?:\/|per|an?)\s?(?:${PERIOD})\b)?(?:\s?(?:${CODES}))?`,
    String.raw`\s*(?:[-–—]|to\b|and\b)\s*`,
    String.raw`${SIGN}?\s?${amount("high")}(?:\s?(?<code>${CODES})\b)?`,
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
const WHERE =
  /^\s*(?:annually|per year|\/year|yearly|USD|CAD)?\s*(?:\([^)]*\)|(?:in|for|if) [^.;]{0,60})/iu;

const LONGEST_LABEL = 120;
const SHORTEST_LABEL = 3;

const read = (groups: Readonly<Record<string, string>>, label: string) => {
  const { period, sign = "" } = groups;
  const code = groups.code ?? DOLLAR_CODE.exec(sign)?.[0];
  const pay = written({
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
  for (const line of HAS_MONEY.test(description)
    ? description.split("\n")
    : []) {
    let end = 0;
    let ofPay = headingHadPay || OF_PAY.test(heading);
    headingHadPay = false;
    for (const { 0: range, groups = {}, index } of line.matchAll(RANGE)) {
      const before = line.slice(end, index).slice(-LONGEST_LABEL).trim();
      const label =
        before.length < SHORTEST_LABEL ? `${heading} ${before}` : before;
      end = index + range.length;
      ofPay ||= OF_PAY.test(`${label} ${groups.period ?? ""}`);
      const pay = ofPay && !NOT_OF_PAY.test(label) && read(groups, label);
      if (pay) {
        headingHadPay = true;
        const where = WHERE.exec(line.slice(end))?.[0] ?? "";
        found.push({ ...pay, label: `${label} ${where}`.trim() });
      }
    }
    heading = line.slice(0, LONGEST_LABEL);
  }
  return found;
};
