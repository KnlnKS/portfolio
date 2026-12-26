import { CONVERTIBLE } from "@portfolio/core/salary";

import { written } from "./ats/connector.ts";
import type { Pay } from "./ats/connector.ts";

export const SOME_DOLLAR = "$";

const CODES = CONVERTIBLE.join("|");
const SIGN = String.raw`(?:(?:USD|CAD|AUD|NZD|SGD|MXN)\s?\$|(?:US|CA|AU|C|A|S)?\$|[€£₹¥]|zł|kr|(?:${CODES})\b)`;
const SIGN_AFTER = String.raw`(?:(?:${CODES})\b|[€£]|zł|\$(?!\s?\d))`;
const PERIOD = "hour|hr|day|week|month|year|yr|annum|annual";
const NOT_A_COUNT_OF_TIME = String.raw`(?![\d.,]*\s?(?:${PERIOD})s\b)`;
const DIGITS = String.raw`(?:\d{1,3}(?:\s\d{3})+(?:[,.]\d{2})?(?![\dKk%])|\d+(?:[,.]\d+)*)`;
const amount = (name: string) =>
  String.raw`(?<![\d.,])(?<${name}>${DIGITS})\s?(?<${name}Magnitude>[KkMm]\b)?`;
const A_PERIOD = String.raw`(?:\s?(?:\/|per|an?)?\s?(?:${PERIOD})\b)?`;
const IN_THE_LOWEST_MARKET = String.raw`(?:\s\[?(?:minimum \w+ )?in our lowest [\w ]+\]?)?`;

const HAS_MONEY = new RegExp(
  String.raw`${SIGN}\s?\d|\d[Kk]?\s?${SIGN_AFTER}`,
  "u"
);
const RANGE = new RegExp(
  [
    String.raw`(?:(?<sign>${SIGN})\s?|(?!401[Kk(])(?=\d[\d,.\s]*\d{3}|\d+[Kk])|(?!\d[\d.]*[^\d$€£₹¥]*${SIGN}\s?\d))`,
    String.raw`${amount("low")},?`,
    String.raw`${A_PERIOD}(?:\s?(?<lowCode>${SIGN_AFTER}))?${A_PERIOD}${IN_THE_LOWEST_MARKET}`,
    String.raw`(?:\s*(?:[-–—]{1,2}|(?:to|TO|and)\b)\s*(?:up to\s)?|\s(?=${SIGN}\d{2,3},\d{3}))`,
    String.raw`(?:(?<highSign>${SIGN})\s?)?${amount("high")}${NOT_A_COUNT_OF_TIME}(?:\s?(?<code>${SIGN_AFTER}))?`,
    String.raw`(?:\s?(?:\/|per|an?)?\s?(?<period>${PERIOD}))?`,
  ].join(""),
  "gu"
);
const FIGURE = new RegExp(
  [
    String.raw`(?<![-–—]\s?|\d[\d.,\s]*)(?:(?<sign>${SIGN})\s?)?${amount("low")}\+?`,
    String.raw`(?:\s?(?<code>${SIGN_AFTER}))?(?:\s(?:gross|base|brutto))?`,
    String.raw`(?:\s?(?:\/|per|an?)?\s?(?<period>${PERIOD}))?`,
  ].join(""),
  "gu"
);
const DOLLAR_CODE = /^[A-Z]{3}(?=\s?\$)/u;
const CODE = /^[A-Z]{3}$/u;

const OF_PAY =
  /\b(?:salar(?:y|ies)|pays?|paid|comp(?:ensation)?|remuneration|wages?|base|cash|earn(?:ings)?|ote|hourly|hour)\b|gehalt|vergütung|salaire|rémunération|salario/iu;
const BY_THE_YEAR = /^(?:year|yr|annum|annual)$/u;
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

const EXTRA_BEFORE =
  /\b(?:bonus(?:es)?|commissions?|equity|grants?|variable|perks?|learning|lunch(?:es)?|meals?|benefits?|insurance|coverage|match|contribut\w*|eligible pay|manag(?:e|ed|ing)|gift|relocation|leave|earn|award|spend|save|premium|commuter|phone|internet|tuition|donat\w*|worth|fees?|401)\b/iu;
const EXTRA_AFTER =
  /^\s*(?:[-–—]\s?\d|%|million|billion|(?:in|of|for|to|worth of|towards?)\b|(?:[\w-]+\s){0,2}(?:bonus\w*|commissions?|variable|equity|stipends?|grants?|benefits?|sign-?on|allowance|credits?|budget|insurance|deductible|match|perks?|spend)\b|(?:\/|per|an?|every|each)\s?(?:bi-?weekly|session|visit|shift|day|credit|class|lesson|consult|patient|mile|lead|call|report|article|video|post|referral|child|student|employee|person)\w*)/iu;
const BY_THE_HOUR =
  /\b(?:hour|hourly|hr|hrs|pay range|pay rate|salary range|hourly rate|level \d)\b|\/\s?hr?\b/iu;
const OPENS_WITH_MONEY = new RegExp(String.raw`^\W{0,3}${SIGN}?\s?\d`, "u");
const CLOSE_BY = 70;
const SHORTEST_SENTENCE = 45;
const MOST_AN_HOUR_PAYS = 1000;

const LONGEST_LABEL = 120;
const SHORTEST_LABEL = 3;

type Groups = Readonly<Record<string, string | undefined>>;

const signed = ({
  code,
  highSign,
  lowCode,
  sign,
  ...groups
}: Groups): Groups => {
  const after = code ?? lowCode ?? "";
  const named = CODE.test(after);
  return {
    ...groups,
    code: named ? after : undefined,
    sign: sign ?? highSign ?? (named ? "" : after),
  };
};

const codeOf = ({ code, sign = "" }: Groups, lastCode: string | undefined) =>
  code ??
  DOLLAR_CODE.exec(sign)?.[0] ??
  (sign === SOME_DOLLAR ? lastCode : undefined);

const labelled = (named: string, rest: string) => {
  const where = WHERE.exec(rest)?.[0] ?? "";
  return `${named.replace(BASE_WITHIN_A_TOTAL, "").trim()} ${where}`.trim();
};

const read = (groups: Groups, code: string | undefined, label: string) => {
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

interface Said {
  readonly groups: Groups;
  readonly label: string;
  readonly line: string;
  readonly name: string;
  readonly rest: string;
}

const isAFigureOfPay = ({ groups, label, line, name, rest }: Said) => {
  const { low, lowMagnitude, period = "" } = groups;
  const sentence = (label.split(/[.;!?]\s/u).at(-1) ?? "").slice(-CLOSE_BY);
  const alone = line.length < SHORTEST_SENTENCE && OPENS_WITH_MONEY.test(line);
  const small = !lowMagnitude && Number(low) < MOST_AN_HOUR_PAYS;
  return (
    !EXTRA_BEFORE.test(sentence) &&
    !EXTRA_AFTER.test(rest) &&
    (OF_PAY.test(`${sentence} ${name} ${period}`) ||
      (alone && period !== "")) &&
    (!small ||
      BY_THE_HOUR.test(`${sentence} ${period} ${rest.slice(0, CLOSE_BY)}`))
  );
};

const payIn = (
  description: string,
  pattern: RegExp,
  isPay: (said: Said) => boolean
) => {
  const found: Pay[] = [];
  let heading = "";
  let headingHadPay = false;
  for (const line of description.split("\n")) {
    let end = 0;
    let code: string | undefined;
    let ofPay = headingHadPay;
    headingHadPay = false;
    for (const match of HAS_MONEY.test(line) ? line.matchAll(pattern) : []) {
      const groups = signed(match.groups ?? {});
      const before = line.slice(end, match.index).slice(-LONGEST_LABEL).trim();
      const label =
        before.length < SHORTEST_LABEL ? `${heading} ${before}` : before;
      end = match.index + match[0].length;
      const rest = line.slice(end);
      const name = NAMED_AFTER.exec(rest)?.[0] ?? "";
      const named = `${label} ${name}`;
      const { period = "" } = groups;
      ofPay ||=
        OF_PAY.test(`${heading} ${named} ${period}`) ||
        BY_THE_YEAR.test(period);
      code = codeOf(groups, code);
      const pay =
        ofPay &&
        !NOT_OF_PAY.test(name ? before : label) &&
        isPay({ groups, label, line, name, rest }) &&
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

export const describedPay = (description: string) => {
  if (!HAS_MONEY.test(description)) {
    return [];
  }
  const ranges = payIn(description, RANGE, () => true);
  return ranges.length > 0
    ? ranges
    : payIn(description, FIGURE, isAFigureOfPay);
};
