import {
  classifyFunction,
  classifyWorkplace,
  describedWorkplace,
} from "@portfolio/core/classify";
import { UNSAID_WORKPLACE } from "@portfolio/core/domain";
import type { Workplace } from "@portfolio/core/domain";
import type { IndexedJob } from "@portfolio/core/jobs";
import { classifyLevels } from "@portfolio/core/level";
import type { Place } from "@portfolio/core/places";
import type { Salary } from "@portfolio/core/salary";
import { oneLine } from "@portfolio/core/text";
import { Array, DateTime, Option } from "effect";

import type { Posting } from "./ats/connector.ts";
import { plainText } from "./description.ts";
import { salaryOf } from "./pay.ts";
import type { Located } from "./places.ts";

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

export interface Prepared extends Omit<
  NormalizedJob,
  "places" | "role" | "salary" | "workplace"
> {
  readonly department: string;
  readonly pay: readonly Salary[];
  readonly workplace: Workplace | null;
}

const postedBy = (at: Posting["postedAt"], now: number) =>
  at === undefined
    ? null
    : Option.match(DateTime.make(at), {
        onNone: () => null,
        onSome: (made) => Math.min(now, DateTime.toEpochMillis(made)),
      });

export const prepare = (
  postings: readonly Posting[],
  now: number
): Prepared[] => {
  const read = postings.map((posting) => ({
    description: plainText(posting.description),
    posting,
    title: oneLine(posting.title),
  }));
  return Array.zipWith(
    read,
    classifyLevels(read),
    ({ description, posting, title }, level) => {
      const department = oneLine(posting.department);
      return {
        department,
        fn: classifyFunction(title, oneLine(posting.team ?? ""), department),
        level,
        pay: posting.pay,
        postedAtMillis: postedBy(posting.postedAt, now),
        posting: posting.id,
        title,
        url: posting.url,
        workplace:
          posting.workplace ??
          classifyWorkplace(
            posting.locations.map(({ name }) => name).join(" ")
          ) ??
          classifyWorkplace(title) ??
          describedWorkplace(description),
      };
    }
  );
};

export const placed = (
  { department, pay, ...job }: Prepared,
  { countrywide, currencies, places }: Located
): NormalizedJob => ({
  ...job,
  places,
  workplace: job.workplace ?? (countrywide ? "remote" : UNSAID_WORKPLACE),
  role: [unplaced(job.title, places), department, job.level]
    .join("\t")
    .toLowerCase(),
  salary: salaryOf(pay, currencies),
});
