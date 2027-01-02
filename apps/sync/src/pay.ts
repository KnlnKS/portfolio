import { DEPTH } from "@portfolio/core/places";
import type { Place } from "@portfolio/core/places";
import { usdRate } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";

import type { Pay, Posting } from "./ats/connector.ts";
import { describedPay, explicitBase, SOME_DOLLAR } from "./described-pay.ts";
import type { Located } from "./places.ts";

const LOWEST_ANNUAL_PAY = 5000;
const LOWEST_ANNUAL_PAY_IN_INDIA = 2500;
const HIGHEST_ANNUAL_PAY_USD = 2_000_000;
const MOST_CURRENCIES_DIFFER = 6;
const MEDIAN_PAY_USD = 180_000;
const MOST_A_RANGE_SPANS = 4;
const MOST_A_MISTYPED_RANGE_SPANS = 2;
const A_DIGIT = 10;
const THOUSAND = 1000;
const LOWEST_MONTHLY_PAY_USD = 2000;
const HIGHEST_MONTHLY_PAY_USD = 12_500;
const MONTHS_A_YEAR = 12;
const PAID_MORE_THAN_THAT_A_YEAR = new Set([
  "CAD",
  "CZK",
  "EUR",
  "GBP",
  "PLN",
  "USD",
]);
const MOST_ALIKE_DIFFER = 2;

const DOLLARS = ["USD", "CAD", "AUD", "NZD", "SGD", "HKD"];
const PESO = "MXN";
const FEWEST_PESOS_A_YEAR = 250_000;
const MILLION = 1_000_000;
const ON_TARGET =
  /\b(?:on[- ]target|ote|target(?:ed)? (?:cash|earnings|variable))\b/iu;
const TOTAL =
  /\b(?:tc|ttcc?|total (?:annual|cash|comp\w*|earnings|on|pay|target))\b/iu;
const EXTRA = /\b(?:bonus|commissions?|equity|sign-?on|variable)\b/iu;
const BASE = /\b(?:base|salary)\b/iu;
const NOT_ALL_YEAR = String.raw`(?:part[- ]?time|per[- ]diem|prn|1099|contract(?:or)?(?! (?:manag|admin|specialist|manufact))|seasonal|temp(?:orary)?|on[- ]call|casual|fixed[- ]term|freelance|locums?|substitute)\b`;
const NAMED_CASUAL = new RegExp(
  String.raw`^(?!.*\bfull[- ]?time\b).*\b${NOT_ALL_YEAR}`,
  "iu"
);
const DESCRIBED_CASUAL = new RegExp(
  String.raw`\b(?:(?:type|status|schedule|classification)\s?[:–-]\s?${NOT_ALL_YEAR}(?![^.\n]{0,20}\bfull\b)|(?:1099|independent contractor|part[- ]?time) (?:position|role|opportunity|basis))`,
  "iu"
);
const ELSEWHERE =
  /\b(?:ex|except|excluding|non|not in|other|outside(?: of)?)\b[^);]*/giu;
const ALSO_CALLED: Readonly<Record<string, readonly string[]>> = {
  "Los Angeles, CA": ["LA"],
  "New York, NY": ["NYC", "NY"],
  "San Francisco, CA": ["SF", "Bay Area"],
  "United Kingdom": ["UK"],
  "United States": ["US", "USA"],
  "Washington, DC": ["DC"],
};

const worth = ({ currency, max }: Salary) => max * usdRate(currency);

const offMedian = ({ currency, max, min }: Salary) =>
  Math.abs(
    Math.log((Math.sqrt(min * max) * usdRate(currency)) / MEDIAN_PAY_USD)
  );

const lowestPayIn = (currency: string) =>
  currency === "INR" ? LOWEST_ANNUAL_PAY_IN_INDIA : LOWEST_ANNUAL_PAY;

const repaired = (pay: Pay): Pay | null => {
  const min = Math.min(pay.min, pay.max);
  const max = Math.max(pay.min, pay.max);
  if (pay.min === 0 || max <= min * MOST_A_RANGE_SPANS) {
    return { ...pay, max, min };
  }
  if (/^9{2,}$/u.test(String(min)) && /^9{5,}$/u.test(String(max))) {
    return null;
  }
  const inThousands = min * THOUSAND;
  if (inThousands <= max && max <= inThousands * MOST_A_RANGE_SPANS) {
    return { ...pay, max, min: inThousands };
  }
  const lostADigit = { ...pay, max, min: min * A_DIGIT };
  const gainedADigit = { ...pay, max: max / A_DIGIT, min };
  const mistyped =
    usdRate(pay.currency) > 0 &&
    lostADigit.min < max &&
    max <= lostADigit.min * MOST_A_MISTYPED_RANGE_SPANS;
  if (!mistyped) {
    const bottomIsAYearsPay =
      min * usdRate(pay.currency) >= lowestPayIn(pay.currency);
    return bottomIsAYearsPay ? { ...pay, max, min } : null;
  }
  return offMedian(lostADigit) <= offMedian(gainedADigit)
    ? lostADigit
    : gainedADigit;
};

const isAMonthsPay = (pay: Pay, currencies: readonly string[]) =>
  pay.kind === "yearly" &&
  PAID_MORE_THAN_THAT_A_YEAR.has(pay.currency) &&
  currencies.includes(pay.currency) &&
  worth(pay) >= LOWEST_MONTHLY_PAY_USD &&
  worth(pay) <= HIGHEST_MONTHLY_PAY_USD;

const isAYearsPay = (pay: Pay) =>
  usdRate(pay.currency) > 0
    ? worth(pay) >= lowestPayIn(pay.currency) &&
      worth(pay) <= HIGHEST_ANNUAL_PAY_USD
    : pay.max >= LOWEST_ANNUAL_PAY;

const agreeing = (pay: readonly Pay[]) => {
  const tops = new Map<string, number>();
  for (const one of pay.filter((each) => worth(each) > 0)) {
    tops.set(one.currency, Math.max(tops.get(one.currency) ?? 0, worth(one)));
  }
  const highest = Math.max(...tops.values());
  const lowest = Math.min(...tops.values());
  return highest > lowest * MOST_CURRENCIES_DIFFER ? [] : pay;
};

const isBasePay = ({ kind, label = "" }: Pay) =>
  kind !== "baseOrTarget" &&
  kind !== "onTarget" &&
  kind !== "total" &&
  !ON_TARGET.test(label) &&
  !TOTAL.test(label) &&
  (BASE.test(label) || !EXTRA.test(label));

const isOnTarget = ({ kind, label = "" }: Pay) =>
  kind === "yearly" &&
  ON_TARGET.test(label) &&
  (!/\bbase\b/iu.test(label) ||
    /\bbase(?: pay| salary)?\s*(?:\+|plus|and) (?:(?:target |uncapped )?commissions?|variable|bonus)\b/iu.test(
      label
    ));

const payKind = (pay: Pay): Pay => {
  if (isOnTarget(pay)) {
    return { ...pay, kind: "onTarget" };
  }
  return pay.kind === "yearly" &&
    /\btc\s*:$|\btotal (?:earnings\b|cash compensation\b|comp(?:ensation)?(?:\s*:$| (?:for this (?:role|position) )?(?:is|of)\s*(?:$|\()|\b.*\bbase (?:plus|and|\+) bonus\b))/iu.test(
      pay.label ?? ""
    )
    ? { ...pay, kind: "total" }
    : pay;
};

const preferring = (pay: readonly Pay[], wanted: (one: Pay) => boolean) => {
  const kept = pay.filter(wanted);
  return kept.length > 0 ? kept : pay;
};

const wordsOf = (text: string) =>
  ` ${text.replaceAll(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

const namesIn = (place: Place, depth: number) => {
  const label = place[depth] ?? "";
  const [name = ""] = label.split(", ");
  const stateCode =
    depth === DEPTH.state ? place[DEPTH.city]?.split(", ")[1] : undefined;
  return [name, stateCode ?? "", ...(ALSO_CALLED[label] ?? [])]
    .filter(Boolean)
    .map(wordsOf);
};

const payAt = (
  pay: readonly Pay[],
  place: Place,
  fallback: readonly Pay[] = pay
) => {
  for (const depth of [DEPTH.city, DEPTH.state, DEPTH.country]) {
    const names = namesIn(place, depth);
    const here = pay.filter(({ label = "" }) => {
      const words = wordsOf(label.replaceAll(ELSEWHERE, ""));
      return names.some((name) => words.includes(name));
    });
    if (here.length > 0) {
      return here;
    }
  }
  return fallback;
};

const spanning = (pay: readonly Pay[]): Salary | null => {
  const [first] = pay;
  if (!first) {
    return null;
  }
  const alike = pay.filter(
    ({ currency, kind, max }) =>
      currency === first.currency &&
      kind === first.kind &&
      max * MOST_ALIKE_DIFFER >= first.max &&
      max <= first.max * MOST_ALIKE_DIFFER
  );
  return {
    currency: first.currency,
    kind: first.kind,
    max: Math.max(...alike.map(({ max }) => max)),
    min: Math.min(...alike.map(({ min }) => min)),
  };
};

const dollarOf = ({ max }: Pay, currencies: readonly string[]) =>
  DOLLARS.find((code) => currencies.includes(code)) ??
  (currencies.includes(PESO) && max >= FEWEST_PESOS_A_YEAR ? PESO : "USD");

const moneyOf = (pay: Pay, currencies: readonly string[]) => {
  if (pay.currency === SOME_DOLLAR) {
    return dollarOf(pay, currencies);
  }
  const [local] = currencies;
  const koruna =
    local === "CZK" &&
    pay.currency === "EUR" &&
    pay.kind === "yearly" &&
    pay.min >= MILLION;
  if (
    local &&
    (koruna || pay.describedCurrency === local) &&
    currencies.every((currency) => currency === local)
  ) {
    return local;
  }
  const isTheirOwn =
    pay.currency === "USD" && pay.max >= MILLION && !currencies.includes("USD");
  return (isTheirOwn && local) || pay.currency;
};

const sameCurrency = (stated: Pay, described: Pay) =>
  stated.currency === described.currency ||
  (described.currency === SOME_DOLLAR && DOLLARS.includes(stated.currency));

const sameAmounts = (stated: Pay, described: Pay, times = 1) =>
  described.min * times === stated.min && described.max * times === stated.max;

const statedOrDescribed = (stated: readonly Pay[], description: string) => {
  const described = describedPay(description);
  const [band] = stated;
  if (!band) {
    return described;
  }
  const [written] = described;
  if (
    stated.length === 1 &&
    described.length === 1 &&
    written &&
    written.currency !== SOME_DOLLAR &&
    written.currency !== band.currency &&
    written.kind === band.kind &&
    sameAmounts(band, written)
  ) {
    return [{ ...band, describedCurrency: written.currency }];
  }
  const annual = /\b(?:brut annuel|annual gross|gross annual)\b/iu.test(
    description
  );
  const pay = stated.map((one) => {
    const matches = (other: Pay, times = 1) =>
      sameAmounts(one, other, times) && sameCurrency(one, other);
    if (annual && one.kind === "yearly") {
      const yearly = described.find(
        (other) => other.kind === "yearly" && matches(other, MONTHS_A_YEAR)
      );
      if (yearly) {
        return { ...one, min: yearly.min, max: yearly.max };
      }
    }
    const target =
      /^total compensation pay range$/iu.test(one.label ?? "") &&
      /\brange below reflects (?:the )?(?:total )?on[- ]target earnings\b/iu.test(
        description
      );
    return target ||
      (!isOnTarget(one) &&
        described.some((other) => isOnTarget(other) && matches(other)))
      ? { ...one, label: `${one.label ?? ""} OTE` }
      : one;
  });
  return pay.every(isOnTarget)
    ? [
        ...pay,
        ...described.filter(
          (base) =>
            explicitBase(base) &&
            pay.some(
              (total) => base.max < total.max && sameCurrency(total, base)
            )
        ),
      ]
    : pay;
};

export const postingPay = (
  { pay, casual }: Pick<Posting, "pay" | "casual">,
  title: string,
  description: string
): readonly Pay[] => {
  const ranges = statedOrDescribed(pay, description);
  const includesIncentive =
    ranges.length > 0 &&
    /\b(?:salary range includes (?:the )?on[- ]target incentive compensation|range is indicative of on[- ]target earnings)\b/iu.test(
      description
    );
  return ranges.map((one) => {
    if (
      includesIncentive &&
      one.kind === "yearly" &&
      !/\bbase\b(?!\s*\/\s*variable\b)/iu.test(one.label ?? "")
    ) {
      return { ...one, kind: "onTarget" };
    }
    return one.kind === "hourly" &&
      (casual ||
        NAMED_CASUAL.test(title) ||
        NAMED_CASUAL.test(one.label ?? "") ||
        DESCRIBED_CASUAL.test(description))
      ? { ...one, kind: "casual" }
      : one;
  });
};

const isTargetRange = (band: Pay) => band.kind === "onTarget";

export const salaryOf = (
  stated: readonly Pay[],
  { currencies, places }: Pick<Located, "currencies" | "places">
) => {
  const pay = agreeing(
    stated
      .map((one) => repaired({ ...one, currency: moneyOf(one, currencies) }))
      .filter((one) => one !== null)
      .map((one) =>
        isAMonthsPay(one, currencies)
          ? {
              ...one,
              max: one.max * MONTHS_A_YEAR,
              min: one.min * MONTHS_A_YEAR,
            }
          : one
      )
      .filter(isAYearsPay)
      .map(payKind)
  );
  const local = preferring(pay, ({ currency }) =>
    currencies.includes(currency)
  );
  if (
    local.length > 1 &&
    local.some(isTargetRange) &&
    local.some(
      (band) => isBasePay(band) && /\bbased hires\b/iu.test(band.label ?? "")
    )
  ) {
    const markets = places.map((place) => payAt(local, place, []));
    const covered = markets.every((bands) => bands.some(isBasePay));
    return spanning(markets.flat().filter(covered ? isBasePay : isTargetRange));
  }
  const base = preferring(local, isBasePay);
  return spanning(
    base.length > 1 && places.length > 0
      ? places.flatMap((place) => payAt(base, place))
      : base
  );
};
