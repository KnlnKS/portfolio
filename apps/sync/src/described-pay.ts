import { CONVERTIBLE } from "@portfolio/core/salary";

import type { Pay } from "./ats/connector.ts";
import { EARNINGS, written } from "./ats/stated-pay.ts";

export const SOME_DOLLAR = "$";

const CODES = CONVERTIBLE.join("|");
const SIGN = String.raw`(?:(?:USD|CAD|AUD|NZD|SGD|MXN)\s?\$|(?:CNY|JPY)\s?¥|(?:US|CA|AU|C|A|S)?\$|[€£₹¥₩₡]|zł|kr|(?:${CODES})\b)`;
const SIGN_AFTER = String.raw`(?:(?:${CODES})\b|[€£]|zł|\$(?!\s?\d))`;
const PERIOD =
  "[Hh]our|[Hh]r|[Dd]ay|[Ww]eek|[Mm]onth|[Yy]ear|[Yy]r|[Aa]nnum|[Aa]nnual";
const NOT_A_COUNT_OF_TIME = String.raw`(?![\d.,]*\s?(?:${PERIOD})s\b)`;
const DIGITS = String.raw`(?:\d{1,3}(?:\s\d{3})+(?:[,.]\d{2})?(?![\dKk%])|\d+(?:[,.]\d+)*)`;
const amount = (name: string) =>
  String.raw`(?<![\d.,])(?<${name}>${DIGITS})(?:\s?(?<${name}Magnitude>[KkMm]\b))?`;
const A_PERIOD = String.raw`(?:\s?(?:\/|per|an?)?\s?(?:${PERIOD})\b)?`;
const BEFORE_TAX = String.raw`(?:\s?\b(?:gross|nett?|brutto)(?: \+ VAT)?)?`;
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
    String.raw`(?:\s*(?:[-–—]{1,2}|(?:to|TO|and|or|et)\b)\s*(?:up to\s)?|\s(?=${SIGN}\d{2,3},\d{3}))`,
    String.raw`(?:(?<highSign>${SIGN})\s?)?${amount("high")}${NOT_A_COUNT_OF_TIME}(?:\s?(?<code>${SIGN_AFTER}))?${BEFORE_TAX}`,
    String.raw`(?:\s?(?:\/|per|an?)?\s?(?<period>${PERIOD}))?`,
  ].join(""),
  "gu"
);
const FIGURE = new RegExp(
  [
    String.raw`(?<!\d[KkMm]?\s?[-–—]\s?|\d[\d.,\s]*)(?:(?<sign>${SIGN})\s?)?${amount("low")}\+?`,
    String.raw`(?:\s?(?<code>${SIGN_AFTER}))?${BEFORE_TAX}`,
    String.raw`(?:\s?(?:\/|per|an?)?\s?(?<period>${PERIOD}))?`,
  ].join(""),
  "gu"
);
const CODE_BEFORE_SYMBOL = /^[A-Z]{3}(?=\s?[$¥])/u;
const CODE = /^[A-Z]{3}$/u;

const OF_PAY =
  /\b(?:salar(?:y|ies)|pays?|paid|comp(?:ensation)?|remuneration|wages?|base|cash|earn(?:ings)?|ote|hourly|hour|hrs?|salaried|(?:estimated|hiring) range|range offered|expect to make|(?:ranges?|target) for this (?:[\w-]+ ){0,3}(?:role|position|job)|(?:tier|zone) [\da-d])\b|💰\s*$|gehalt|vergütung|salaire|rémunération|salari[os]|retribuzione|compensaci[oó]n/iu;
const SURELY_OF_PAY =
  /\b(?:(?:base|starting|annual|hourly) (?:pay|rate|salary|wage|compensation)|(?:pay|salary|compensation|hiring) (?:range|rate))\b|\b(?:pay|salary|compensation): ?$|💰\s*$/iu;
const BY_THE_YEAR = /^(?:year|yr|annum|annual)$/u;
const NOT_OF_PAY =
  /\b(?:revenue|arr|acv|aum|raised|funding|deals?|quotas?|budgets?|contracts?|valuation|series [a-e]|stipends?|reimburse\w*|allowance|referral|sign-?on|commission[- ]only|bonus of|loans?|assets|transactions?|customers?|clients?)\b/iu;
const WHAT_A_SELLER_BRINGS_IN =
  /^(?:ly)?\s*(?:(?:annual|contract|new|recurring|sales|yearly)\s)*(?:arr|acv|bookings|budgets?|quotas?|revenues?|sales|value)\b/iu;
const RATE = /\b(?:hourly|weekly|monthly)\b/iu;
const ON_TARGET = String.raw`(?:ote|on[- ]target)\b`;
const WHERE = new RegExp(
  String.raw`^\s*(?:annually|per year|\/year|yearly|USD|CAD)?\s*(?:\([^)$€£]*\)|(?:in|for|if) (?:(?!\b${ON_TARGET})[^.;]){0,60})`,
  "iu"
);
const NAMED_AFTER = new RegExp(
  String.raw`^\s*(?:(?:uncapped|annual|total|cash) )*(?:base|comp(?:ensation)?|salary|${ON_TARGET})\b`,
  "iu"
);
const BASE_WITHIN_A_TOTAL = new RegExp(
  String.raw`^.*\b${ON_TARGET}(?=.*\bbase\b(?!.*(?:\+|\b(?:and|plus)\b)))`,
  "iu"
);

const EXTRA_BEFORE =
  /\b(?:bonus(?:es)?|commissions?|equity|grants?|variable|perks?|learning|lunch(?:es)?|meals?|benefits?|insurance|coverage|match|contribut\w*|eligible pay|manag(?:e|ed|ing)|gift|relocation|leave|earn|award|spend|save|premium|commuter|phone|internet|tuition|donat\w*|worth|fees?|(?:performers|can|may) exceed|401)\b/iu;
const FOR_SOMETHING =
  /^\s*(?:in|of|for(?! base salary\b)|to|worth of|towards?)\b/iu;
const EXTRA_AFTER =
  /^\s*(?:[-–—]\s?\d|%|million|billion|(?:(?!(?:and|before|or|plus|with)\b)[\w-]+\s){0,2}(?:bonus\w*|commissions?|variable|equity|stipends?|grants?|benefits?|sign-?on|allowance|credits?|budget|insurance|deductible|match|perks?|spend)\b)/iu;
const FOR_A_PIECE =
  /^\s*(?:\/|(?:per|an?|every|each)\b)\s?(?:[\w-]+ ){0,2}(?:bi-?weekly|session|visit|shift|day|credit|class|lesson|consult|patient|mile|lead|call|report|article|video|post|referral|child|student|employee|person)/iu;
const BY_THE_HOUR =
  /\b(?:hour|hourly|hr|hrs|pay range|pay rate|salary range|hourly rate|level \d)\b|\/\s?hr?\b/iu;
const A_RANGE_ALONE = new RegExp(
  String.raw`^(?:[^:|$€£₹]{0,60}[:|])*\W{0,3}(?:${SIGN})?\s?\d{2,3}(?:,\d{3}(?:\.00)?|\.?\d*\s?[Kk])?\s?(?:${SIGN_AFTER})?\s?[-–—]\s?(?:${SIGN})?\s?\d{2,3}(?:,\d{3}(?:\.00)?|\.?\d*\s?[Kk])\s?(?:${SIGN_AFTER})?\s?(?:\W*$|\+|(?:salary|base|total|depending|based|annual|DOE)\b|(?:\/|per|an?)\s?(?:${PERIOD})\b)`,
  "iu"
);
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
  period,
  sign,
  ...groups
}: Groups): Groups => {
  const after = code ?? lowCode ?? "";
  const named = CODE.test(after);
  return {
    ...groups,
    code: named ? after : undefined,
    period: period?.toLowerCase(),
    sign: sign ?? highSign ?? (named ? "" : after),
  };
};

const codeOf = ({ code, sign = "" }: Groups, lastCode: string | undefined) =>
  code ??
  CODE_BEFORE_SYMBOL.exec(sign)?.[0] ??
  (sign === SOME_DOLLAR ? lastCode : undefined);

const labelled = (named: string, rest: string) => {
  if (/\bcommission for (?:an? )?(?:expected )?ote of\s*$/iu.test(named)) {
    return "OTE";
  }
  const where = WHERE.exec(rest)?.[0] ?? "";
  return `${named.replace(BASE_WITHIN_A_TOTAL, "").trim()}${where}`.trim();
};

const withBasis = (pay: Pay, named: string, rest: string): Pay => {
  if (/\btotal cash compensation\b/iu.test(named)) {
    const share = /^,? inclusive of base salary of ([1-9]\d?)% and /iu.exec(
      rest
    )?.[1];
    if (share) {
      const base = (value: number) => Math.round((value * Number(share)) / 100);
      return {
        ...pay,
        min: base(pay.min),
        max: base(pay.max),
        label: "Base salary",
      };
    }
  }
  const label = labelled(named, rest);
  const total =
    /\btotal compensation$/iu.test(named) ||
    /^(?:\.\s+(?:the|this) range represents total compensation|, comprised of (?:both )?base salary and equity)\b/iu.test(
      rest
    );
  return pay.kind === "yearly" && total
    ? { ...pay, kind: "total", label }
    : { ...pay, label };
};

const read = (groups: Groups, code: string | undefined, label: string) => {
  const { period, sign } = groups;
  const [pay] = written({
    ...groups,
    code,
    prefix: label,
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

const lastSentence = (text: string) => text.split(/[.;!?]\s/u).at(-1) ?? "";

const isOfSomethingElse = (before: string, after: string) =>
  /\b(?:quotas?|arr|acv|bookings|revenue)\s*[:=]?$/iu.test(before) ||
  WHAT_A_SELLER_BRINGS_IN.test(after) ||
  (NOT_OF_PAY.test(before) && !SURELY_OF_PAY.test(lastSentence(before)));

const isAFigureOfPay = ({ groups, label, line, name, rest }: Said) => {
  const { low, lowMagnitude, period = "" } = groups;
  const sentence = lastSentence(label).slice(-CLOSE_BY);
  const sure = SURELY_OF_PAY.test(sentence);
  const alone =
    period !== "" &&
    line.length < SHORTEST_SENTENCE &&
    OPENS_WITH_MONEY.test(line);
  const isRate = period.startsWith("h") && (alone || sure);
  const small = !lowMagnitude && Number(low) < MOST_AN_HOUR_PAYS;
  return (
    (name !== "" ||
      isRate ||
      (!EXTRA_BEFORE.test(sentence.split(SURELY_OF_PAY).at(-1) ?? "") &&
        !EXTRA_AFTER.test(rest))) &&
    !FOR_A_PIECE.test(rest) &&
    (sure || period !== "" || !FOR_SOMETHING.test(rest)) &&
    (alone || OF_PAY.test(`${sentence} ${name} ${period}`)) &&
    (!small ||
      BY_THE_HOUR.test(`${sentence} ${period} ${rest.slice(0, CLOSE_BY)}`))
  );
};

const payLabel = (heading: string, before: string, period = "") =>
  before.length < SHORTEST_LABEL && !/^h/iu.test(period)
    ? `${heading} ${before}`
    : before;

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
      if (!groups.sign && !groups.code) {
        continue;
      }
      const before = line.slice(end, match.index).slice(-LONGEST_LABEL).trim();
      const label = payLabel(heading, before, groups.period);
      end = match.index + match[0].length;
      const rest = line.slice(end);
      const name = NAMED_AFTER.exec(rest)?.[0] ?? "";
      const named = `${label} ${name}`;
      const { period = "" } = groups;
      ofPay ||=
        OF_PAY.test(`${heading} ${named} ${period}`) ||
        BY_THE_YEAR.test(period) ||
        (A_RANGE_ALONE.test(line) && !NOT_OF_PAY.test(line));
      code = codeOf(groups, code);
      const pay =
        ofPay &&
        !isOfSomethingElse(name ? lastSentence(before) : label, rest) &&
        isPay({ groups, label, line, name, rest }) &&
        read(groups, code, label);
      if (pay) {
        headingHadPay = true;
        found.push(withBasis(pay, named, rest));
      }
    }
    heading = line;
  }
  return found;
};

export const explicitBase = ({ label = "" }: Pay) =>
  /\b(?:annual salary|base (?:pay|salary))\b/iu.test(label) &&
  !EARNINGS.test(label);

const LAKH = 100_000;
const FIXED_IN_LAKHS =
  /\b(\d+(?:\.\d+)?)L\s*[-–]\s*(\d+(?:\.\d+)?)L fixed annual salary\b/giu;

export const describedPay = (text: string) => {
  const description = text.replaceAll(
    FIXED_IN_LAKHS,
    (_, low: string, high: string) =>
      `Fixed annual salary: INR ${Number(low) * LAKH}–${Number(high) * LAKH}`
  );
  if (!HAS_MONEY.test(description)) {
    return [];
  }
  const ranges = payIn(
    description
      .replaceAll(
        /on[- ]target earnings \(base pay \+ commissions?\) are:\n([^\n$]{1,55})\n/giu,
        "$1 OTE: "
      )
      .replaceAll(
        /\.\n(?=(?:the|this) range represents total compensation\b)/giu,
        ". "
      ),
    RANGE,
    ({ rest }) => !FOR_A_PIECE.test(rest)
  );
  if (ranges.length === 0) {
    return payIn(description, FIGURE, isAFigureOfPay);
  }
  const hiring = ranges.filter(({ label = "" }) =>
    /\bcurrent hiring range\b/iu.test(label)
  );
  const current = hiring.length && !ranges.some(explicitBase) ? hiring : ranges;
  return current.every(({ label = "" }) => EARNINGS.test(label))
    ? [
        ...payIn(description, FIGURE, isAFigureOfPay).filter(explicitBase),
        ...current,
      ]
    : current;
};
