import {
  classifyFunction,
  namedWorkplace,
  settledWorkplace,
} from "@portfolio/core/classify";
import { UNSAID_WORKPLACE } from "@portfolio/core/domain";
import type { Workplace } from "@portfolio/core/domain";
import type { IndexedJob } from "@portfolio/core/jobs";
import { classifyLevels } from "@portfolio/core/level";
import type { Place } from "@portfolio/core/places";
import { oneLine } from "@portfolio/core/text";
import { Array, DateTime, Option } from "effect";

import { unaddressed } from "./ats/connector.ts";
import type { Location, Pay, Posting } from "./ats/connector.ts";
import { describedCountry } from "./described-country.ts";
import { describedPay } from "./described-pay.ts";
import { plainText } from "./description.ts";
import { casually, salaryOf } from "./pay.ts";
import type { Located } from "./places.ts";

const PLACEHOLDER =
  /^(?:(?:sample|test|dummy|placeholder|example|template)(?: (?:job|posting|position|role|opening))?$|default template)|\bjob template$|\(template\)$/iu;

export const isPlaceholder = (title: string) =>
  PLACEHOLDER.test(oneLine(title));

const SEAT =
  /\b(?:[Rr]elocat\w+ to|[Bb]ased in)(?: the)? (\p{Lu}[^()–,;|]*)|(?:[(|–]| -) ?(\p{Lu}[^()–,;|]*?)[ ‑-][Bb]ased\b/u;

const seatIn = (title: string) => {
  const [, relocated, based] = SEAT.exec(title) ?? [];
  return relocated ?? based ?? null;
};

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

interface Prepared extends Omit<
  NormalizedJob,
  "places" | "role" | "salary" | "workplace"
> {
  readonly department: string;
  readonly otherwiseIn: string | null;
  readonly pay: readonly Pay[];
  readonly seat: string | null;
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
  now: number,
  place: string | null = null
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
        pay: casually(
          posting.pay.length > 0 ? posting.pay : describedPay(description),
          title,
          description
        ),
        postedAtMillis: postedBy(posting.postedAt, now),
        posting: posting.id,
        otherwiseIn: describedCountry(description) ?? place,
        seat: seatIn(title),
        title,
        url: posting.url,
        workplace: settledWorkplace(
          posting.workplace ??
            namedWorkplace(
              title,
              posting.locations.map(({ name }) => name).join(" ")
            ),
          description
        ),
      };
    }
  );
};

const isWithin = (place: Place, outer: Place) =>
  outer.every((label, depth) => label === "" || label === place[depth]);

export const locatedBy = (
  locate: (postings: readonly (readonly Location[])[]) => readonly Located[],
  jobs: readonly Pick<Prepared, "otherwiseIn" | "seat">[],
  locations: readonly (readonly Location[])[]
) => {
  const locateNamed = (names: readonly (string | null)[]) =>
    locate(names.map((name) => (name === null ? [] : [unaddressed(name)])));
  const seats = locateNamed(jobs.map(({ seat }) => seat));
  const others = locateNamed(jobs.map(({ otherwiseIn }) => otherwiseIn));
  return Array.zipWith(
    locate(locations),
    Array.zip(seats, others),
    (board, [seat, other]) => {
      const elsewhere =
        seat.places.length > 0 &&
        !board.places.some((place) =>
          seat.places.some((outer) => isWithin(place, outer))
        );
      if (elsewhere) {
        return seat;
      }
      return board.places.length > 0
        ? board
        : { ...other, countrywide: board.countrywide };
    }
  );
};

export const placed = (
  { department, pay, seat: _seat, otherwiseIn: _otherwise, ...job }: Prepared,
  { countrywide, currencies, places }: Located
): NormalizedJob => ({
  ...job,
  places,
  workplace:
    job.workplace ??
    (countrywide && job.fn !== "trades" ? "remote" : UNSAID_WORKPLACE),
  role: [unplaced(job.title, places), department, job.level]
    .join("\t")
    .toLowerCase(),
  salary: salaryOf(pay, { currencies, places }),
});

const rowOf = ({ places, title }: NormalizedJob) =>
  [
    title.toLowerCase(),
    ...places.map((place) => place.join("\t")).toSorted(),
  ].join("\n");

export const newestOfEach = (jobs: readonly NormalizedJob[]) => {
  const oldestFirst = jobs.toSorted(
    (a, b) => (a.postedAtMillis ?? 0) - (b.postedAtMillis ?? 0)
  );
  return [...new Map(oldestFirst.map((job) => [rowOf(job), job])).values()];
};
