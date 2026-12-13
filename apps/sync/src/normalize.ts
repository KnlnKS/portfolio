import { classifyFunction, classifyWorkplace } from "@portfolio/core/classify";
import type { Level } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import type { IndexedJob } from "@portfolio/core/jobs";
import { classifyLevels } from "@portfolio/core/level";
import type { Place } from "@portfolio/core/places";
import { usdRate } from "@portfolio/core/salary";
import type { Salary } from "@portfolio/core/salary";
import { oneLine } from "@portfolio/core/text";
import { Array, DateTime, Option } from "effect";

import type { BoardRef, Location, Posting } from "./ats/connector.ts";
import { describe, plainText } from "./description.ts";
import type { Located } from "./places.ts";

const LOWEST_ANNUAL_PAY = 5000;
const HIGHEST_ANNUAL_PAY_USD = 2_000_000;
const MOST_CURRENCIES_DIFFER = 6;

const worth = ({ currency, max }: Salary) => max * usdRate(currency);

const isAYearsPay = (pay: Salary) =>
  pay.max >= LOWEST_ANNUAL_PAY && worth(pay) <= HIGHEST_ANNUAL_PAY_USD;

const agreeing = (pay: readonly Salary[]) => {
  const tops = new Map<string, number>();
  for (const one of pay.filter((each) => worth(each) > 0)) {
    tops.set(one.currency, Math.max(tops.get(one.currency) ?? 0, worth(one)));
  }
  const highest = Math.max(...tops.values());
  const lowest = Math.min(...tops.values());
  return highest > lowest * MOST_CURRENCIES_DIFFER ? [] : pay;
};

const paidThere = (pay: readonly Salary[], currencies: readonly string[]) =>
  pay.find(({ currency }) => currencies.includes(currency)) ?? pay[0] ?? null;

const PLACEHOLDER =
  /^(?:sample|test|dummy|placeholder|example)(?: (?:job|posting|position|role|opening))?$/iu;

export const isPlaceholder = (title: string) =>
  PLACEHOLDER.test(oneLine(title));

const TITLE_TAIL = /^(.*?)\s*(?:\(([^()]*)\)|[-–—|,:]\s*([^-–—|:()]+))$/u;
const PLACE_FILLER = new Set(["area", "based", "greater", "metro", "region"]);

const wordsOf = (text: string) => text.toLowerCase().match(/\p{L}+/gu) ?? [];

const unplaced = (title: string, places: readonly Place[]) => {
  const [, head = title, bracketed, trailing] = TITLE_TAIL.exec(title) ?? [];
  const named = new Set(places.flat().flatMap(wordsOf));
  const tail = wordsOf(bracketed ?? trailing ?? "");
  return tail.length > 0 &&
    tail.every((word) => named.has(word) || PLACE_FILLER.has(word))
    ? head
    : title;
};

export interface NormalizedJob extends Omit<IndexedJob, "company"> {
  readonly role: string;
}

export const normalize = (
  { ats, board }: BoardRef,
  posting: Posting,
  level: Level,
  now: number,
  locate: (locations: readonly Location[]) => Located
): NormalizedJob => {
  const id = hash32(`${ats}:${board}:${posting.id}`);
  const title = oneLine(posting.title);
  const department = oneLine(posting.department);
  const { currencies, places } = locate(posting.locations);
  const postedAtMillis =
    posting.postedAt === undefined
      ? null
      : Option.match(DateTime.make(posting.postedAt), {
          onNone: () => null,
          onSome: (at) => Math.min(now, DateTime.toEpochMillis(at)),
        });
  const salary = paidThere(
    agreeing(posting.pay.filter(isAYearsPay)),
    currencies
  );
  const classified = {
    fn: classifyFunction(title, posting.department),
    level,
    workplace:
      posting.workplace ??
      classifyWorkplace(
        [title, ...posting.locations.map(({ name }) => name)].join(" ")
      ),
  };

  return {
    ...classified,
    id,
    places,
    posting: posting.id,
    postedAtMillis,
    role: [unplaced(title, places), department, classified.level]
      .join("\t")
      .toLowerCase(),
    salary,
    title,
    url: posting.url,
  };
};

export const normalizeBoard = (
  ref: BoardRef,
  postings: readonly Posting[],
  now: number,
  locate: (locations: readonly Location[]) => Located
): NormalizedJob[] => {
  const levels = classifyLevels(
    postings.map((posting) => ({
      description: plainText(describe(posting.description)),
      title: oneLine(posting.title),
    }))
  );
  return Array.zipWith(postings, levels, (posting, level) =>
    normalize(ref, posting, level, now, locate)
  );
};
