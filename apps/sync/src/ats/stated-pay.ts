import {
  CURRENCY_SYMBOLS,
  HOURS_A_YEAR,
  usdRate,
} from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";

export const EARNINGS = /\b(?:ote|on[- ]target earnings)\b/iu;
const TARGET_RANGE =
  /\b(?:on[- ]target earnings(?: \(["“']?ote["”']?\))?|ote) range\b/iu;

export const earningsLabel = (
  title: string,
  ...notes: readonly (string | undefined)[]
) =>
  notes.some(
    (note) =>
      note &&
      EARNINGS.test(note) &&
      !/(?:\bnot (?:an? )?|%\s*)ote\b/iu.test(note) &&
      (TARGET_RANGE.test(note) || !/\bbase\b/iu.test(note))
  )
    ? `${title} OTE`.trim()
    : title;

const RATES = [
  ["hour", HOURS_A_YEAR],
  ["week", 52],
  ["month", 12],
] as const;
const MOST_AN_UNNAMED_HOUR_PAYS = 100;
const MOST_A_RATE_PAYS_USD = 500_000;

const timesAYear = (period: string, high: number, usd: number) => {
  const named = period.toLowerCase();
  const times =
    RATES.find(([word]) => named.includes(word))?.[1] ??
    (high < MOST_AN_UNNAMED_HOUR_PAYS ? HOURS_A_YEAR : 1);
  return high * times * usd > MOST_A_RATE_PAYS_USD ? 1 : times;
};

const byTheYear = (
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string | null | undefined,
  period?: string | null
): readonly Salary[] => {
  const high = max ?? min ?? 0;
  if (!currency || high <= 0) {
    return [];
  }
  const code = currency.toUpperCase();
  const times = timesAYear(period ?? "", high, usdRate(code));
  return [
    {
      currency: code,
      kind: times === HOURS_A_YEAR ? "hourly" : "yearly",
      max: high * times,
      min: (min ?? 0) * times,
    },
  ];
};

const FEWEST_THOUSANDS_A_YEAR = 50;
const MOST_THOUSANDS_A_YEAR = 500;

const withThousands = (pay: readonly Salary[]) =>
  pay.map((one) =>
    one.min >= FEWEST_THOUSANDS_A_YEAR &&
    one.min < one.max &&
    one.max <= MOST_THOUSANDS_A_YEAR
      ? { ...one, max: one.max * 1000, min: one.min * 1000 }
      : one
  );

export const annual = (...stated: Parameters<typeof byTheYear>) =>
  withThousands(byTheYear(...stated));

const CURRENCIES: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries(CURRENCY_SYMBOLS).map(([code, symbol]) => [symbol, code])
  ),
  A$: "AUD",
  AU$: "AUD",
  C$: "CAD",
  S$: "SGD",
  US$: "USD",
  zł: "PLN",
  "₡": "CRC",
  "₩": "KRW",
};
const MAGNITUDES: Readonly<Record<string, number>> = { K: 1e3, M: 1e6 };
const STATED_PAY =
  /(?<sign>[^\d\s,.]{1,3})\s?(?<low>[\d,.]+)(?<lowMagnitude>[KM])?\+?(?:\s*[–-]\s*[^\d\s,.]{0,3}\s?(?<high>[\d,.]+)(?<highMagnitude>[KM])?)?(?:\s+(?<code>[A-Z]{3})\b)?\s*(?:\/\s*(?<period>\w+))?/u;

const SHORTEST_WHOLE_AMOUNT = 1000;

const THOUSANDS = /[,.\s](?=\d{3}(?!\d))/gu;
const DECIMAL_COMMA = /,(?=\d{1,2}$)/u;

const amount = (digits: string | undefined, magnitude = "") => {
  if (digits === undefined) {
    return null;
  }
  const figure = Number(
    digits.replaceAll(THOUSANDS, "").replace(DECIMAL_COMMA, ".")
  );
  return figure < SHORTEST_WHOLE_AMOUNT
    ? figure * (MAGNITUDES[magnitude.toUpperCase()] ?? 1)
    : figure;
};

const bottomOf = (
  digits: string | undefined,
  magnitude: string | undefined,
  topMagnitude: string | undefined,
  top: number | null
) => {
  const alike = amount(digits, magnitude ?? topMagnitude);
  return alike !== null && top !== null && alike > top
    ? amount(digits, magnitude)
    : alike;
};

const CEILING = /\b(?:up to|maximum|max|at most)[:\s]*$/iu;

export const written = ({
  code,
  high,
  highMagnitude,
  low,
  lowMagnitude,
  period,
  prefix = "",
  sign = "",
}: Readonly<Record<string, string | undefined>>) => {
  const top = amount(high, highMagnitude);
  const bottom = bottomOf(low, lowMagnitude, highMagnitude, top);
  if (Number.isNaN(top) || Number.isNaN(bottom)) {
    return [];
  }
  const ceiling = top === null && CEILING.test(prefix);
  return byTheYear(
    ceiling ? null : bottom,
    ceiling ? bottom : top,
    code ?? CURRENCIES[sign] ?? (/^[A-Z]{3}$/u.test(sign) ? sign : null),
    period
  );
};

export const statedPay = (text: string) => {
  const match = STATED_PAY.exec(text);
  return match
    ? withThousands(
        written({ ...match.groups, prefix: text.slice(0, match.index) })
      )
    : [];
};
