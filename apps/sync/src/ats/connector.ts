import { Workplace } from "@portfolio/core/domain";
import {
  CURRENCY_SYMBOLS,
  HOURS_A_YEAR,
  Salary,
  usdRate,
} from "@portfolio/core/salary";
import { Array as Arr, Clock, Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";

import { isMissing } from "../http.ts";
import type { SourceError } from "../http.ts";
import { Store } from "../store.ts";

export const Ats = Schema.Literals([
  "greenhouse",
  "lever",
  "ashby",
  "rippling",
  "gem",
  "bamboohr",
  "dover",
  "comeet",
  "workable",
  "workday",
  "breezy",
  "smartrecruiters",
  "deel",
  "hibob",
  "jazzhr",
  "jobvite",
  "leapsome",
  "recruitee",
  "teamtailor",
  "adp",
  "hosted",
  "inhire",
  "keka",
  "manatal",
  "oracle",
  "paycor",
  "paylocity",
  "personio",
  "pinpoint",
  "polymer",
  "ukg",
  "zoho",
  "careers",
  "yc",
]);
export type Ats = typeof Ats.Type;

export const BoardRef = Schema.Struct({ ats: Ats, board: Schema.String });
export type BoardRef = typeof BoardRef.Type;

export const BOARD_SLUG = String.raw`([a-z0-9][\w.-]*)`;
const DETAILS_AT_ONCE = 6;

export const Location = Schema.Struct({
  address: Schema.String,
  country: Schema.optionalKey(Schema.String),
  name: Schema.String,
});
export type Location = typeof Location.Type;

export const unaddressed = (name: string): Location => ({ address: "", name });

export const placeName = (...parts: readonly (string | undefined)[]) =>
  Arr.dedupe(parts.flatMap((part) => part || [])).join(", ");

const COUNTRY_CODE = /^[A-Z]{2}$/u;

export const locatedAt = (
  city: string | undefined,
  region: string | undefined,
  country: string | undefined
): Location => {
  const name = placeName(city, region, country);
  if (!country || !COUNTRY_CODE.test(country)) {
    return { address: name, name };
  }
  const said = city || region ? name : "";
  return { address: said, country, name: said };
};

export const Pay = Schema.Struct({
  ...Salary.fields,
  label: Schema.optionalKey(Schema.String),
});
export type Pay = typeof Pay.Type;

export const Posting = Schema.Struct({
  department: Schema.String,
  description: Schema.String,
  id: Schema.String,
  locations: Schema.Array(Location),
  pay: Schema.Array(Pay),
  postedAt: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
  team: Schema.optional(Schema.String),
  title: Schema.String,
  url: Schema.String,
  workplace: Schema.NullOr(Workplace),
});
export type Posting = typeof Posting.Type;

export interface Page {
  readonly html: string;
  readonly url: string;
}

export interface AtsConnector {
  readonly ats: Ats;
  readonly backup?: true;
  readonly keepsLast?: true;
  readonly readWithin?: `${number} minutes`;
  readonly find: (html: string) => readonly string[];
  readonly listedOn?: (page: Page) => number;
  readonly leads?: (html: string) => readonly string[];
  readonly vouching?: (
    board: string
  ) => Effect.Effect<string, SourceError, HttpClient.HttpClient>;
  readonly hiring?: (
    board: string
  ) => Effect.Effect<boolean, SourceError, HttpClient.HttpClient>;
  readonly postings: (
    board: string
  ) => Effect.Effect<
    readonly Posting[],
    SourceError,
    HttpClient.HttpClient | Store
  >;
}

export const postingsFile = ({ ats, board }: BoardRef) =>
  `postings/${ats}/${encodeURIComponent(board)}.json`;

export const incremental = <Item extends { readonly id: string }, R>(
  ats: Ats,
  list: (board: string) => Effect.Effect<readonly Item[], SourceError, R>,
  detail: (board: string, item: Item) => Effect.Effect<Posting, SourceError, R>,
  dated: (
    board: string,
    open: readonly Posting[],
    hasNew: boolean
  ) => Effect.Effect<readonly Posting[], never, R> = (_board, open) =>
    Effect.succeed(open)
) =>
  Effect.fn(`${ats}.postings`)(function* postings(board: string) {
    const store = yield* Store;
    const file = postingsFile({ ats, board });
    const fetched = new Map(
      ((yield* store.read(file, Schema.Array(Posting))) ?? []).map(
        (posting) => [posting.id, posting]
      )
    );
    const [read, failed] = yield* Effect.partition(
      yield* list(board),
      (item) => {
        const posting = fetched.get(item.id);
        return posting
          ? Effect.succeed(posting)
          : detail(board, item).pipe(
              Effect.catchIf(isMissing, () => Effect.succeed(null))
            );
      },
      { concurrency: DETAILS_AT_ONCE }
    );
    const listed = read.filter((posting) => posting !== null);
    const open = yield* dated(
      board,
      listed,
      fetched.size > 0 && listed.some(({ id }) => !fetched.has(id))
    );
    yield* store.write(file, open);
    const [failure] = failed;
    return failure ? yield* failure : open;
  });

export const datedOnceSeen = Effect.fnUntraced(function* datedOnceSeen(
  ref: BoardRef,
  open: readonly Posting[]
) {
  const store = yield* Store;
  const file = postingsFile(ref);
  const last = yield* store.read(file, Schema.Array(Posting));
  const seen = new Map(last?.map(({ id, postedAt }) => [id, postedAt]));
  const now = yield* Clock.currentTimeMillis;
  const dated = open.map((posting) => ({
    ...posting,
    postedAt:
      last === null || seen.has(posting.id) ? seen.get(posting.id) : now,
  }));
  yield* store.write(file, dated);
  return dated;
});

export const matches = (
  html: string,
  pattern: RegExp,
  board = (match: RegExpExecArray) => (match[1] ?? "").toLowerCase()
) => [...new Set(Array.from(html.matchAll(pattern), board))];

export const linked = (...patterns: readonly string[]) => {
  const compiled = patterns.map((pattern) => new RegExp(pattern, "giu"));
  return (html: string) => [
    ...new Set(compiled.flatMap((pattern) => matches(html, pattern))),
  ];
};

const NOT_COMPANIES = new Set([
  "api",
  "app",
  "assets",
  "attachments",
  "careers",
  "careers-analytics",
  "cdn",
  "developers",
  "files",
  "help",
  "www",
]);

export const companiesAt = (host: string) => {
  const subdomains = linked(String.raw`(?<![\w.-])([a-z0-9][\w-]*)\.${host}\b`);
  return (html: string) =>
    subdomains(html).filter((name) => !NOT_COMPANIES.has(name));
};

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
      min: (min || high) * times,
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

export const written = ({
  code,
  high,
  highMagnitude,
  low,
  lowMagnitude,
  period,
  sign = "",
}: Readonly<Record<string, string | undefined>>) => {
  const top = amount(high, highMagnitude);
  const bottom = bottomOf(low, lowMagnitude, highMagnitude, top);
  if (Number.isNaN(top) || Number.isNaN(bottom)) {
    return [];
  }
  return byTheYear(
    bottom,
    top,
    code ?? CURRENCIES[sign] ?? (/^[A-Z]{3}$/u.test(sign) ? sign : null),
    period
  );
};

export const statedPay = (text: string) =>
  withThousands(written(STATED_PAY.exec(text)?.groups ?? {}));
