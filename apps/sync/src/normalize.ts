import { UNSAID_WORKPLACE } from "@portfolio/core/domain";
import type { Workplace } from "@portfolio/core/domain";
import { classifyFunction } from "@portfolio/core/function";
import type { IndexedJob } from "@portfolio/core/jobs";
import { classifyLevels } from "@portfolio/core/level";
import type { Place } from "@portfolio/core/places";
import { oneLine } from "@portfolio/core/text";
import { namedWorkplace, settledWorkplace } from "@portfolio/core/workplace";
import { Array, DateTime, Option } from "effect";
import { decodeHTML } from "entities";

import { unaddressed } from "./ats/connector.ts";
import type { Location, Pay, Posting } from "./ats/connector.ts";
import { describedCountry } from "./described-country.ts";
import { describedPay } from "./described-pay.ts";
import { plainText } from "./description.ts";
import { casually, salaryOf } from "./pay.ts";
import type { Located } from "./places.ts";

const COPIED = /^Copy of | \(copy\)$/gu;
const SEAT =
  /\b(?:[Rr]elocat\w+ to|[Bb]ased in)(?: the)? (\p{Lu}[^()–,;|]*)|(?:[(|–]| -) ?(\p{Lu}[^()–,;|]*?)[ ‑-][Bb]ased\b/u;

const bare = (name: string | null | undefined) =>
  name ? [unaddressed(name)] : [];

const seatIn = (title: string) => {
  const [, relocated, based] = SEAT.exec(title) ?? [];
  return bare(relocated ?? based);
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

interface Prepared {
  readonly department: string;
  readonly job: Omit<NormalizedJob, "places" | "role" | "salary" | "workplace">;
  readonly locations: readonly Location[];
  readonly otherwiseIn: readonly Location[];
  readonly pay: readonly Pay[];
  readonly seat: readonly Location[];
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
    title: oneLine(decodeHTML(posting.title)).replaceAll(COPIED, ""),
  }));
  return Array.zipWith(
    read,
    classifyLevels(read),
    ({ description, posting, title }, level) => {
      const department = oneLine(posting.department);
      return {
        department,
        job: {
          fn: classifyFunction(title, oneLine(posting.team ?? ""), department),
          level,
          postedAtMillis: postedBy(posting.postedAt, now),
          posting: posting.id,
          title,
          url: posting.url,
        },
        locations: posting.locations,
        otherwiseIn: bare(describedCountry(description) ?? place),
        pay: casually(
          posting.pay.length > 0 ? posting.pay : describedPay(description),
          title,
          description
        ),
        seat: seatIn(title),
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

type Locate = (locations: readonly Location[]) => Located;

const located = (
  locate: Locate,
  { locations, otherwiseIn, seat }: Prepared
): Located => {
  const board = locate(locations);
  const seated = locate(seat);
  const elsewhere =
    seated.places.length > 0 &&
    !board.places.some((place) =>
      seated.places.some((outer) => isWithin(place, outer))
    );
  if (elsewhere) {
    return seated;
  }
  return board.places.length > 0
    ? board
    : { ...locate(otherwiseIn), countrywide: board.countrywide };
};

export const placed = (locate: Locate, prepared: Prepared): NormalizedJob => {
  const { department, job, pay, workplace } = prepared;
  const { countrywide, currencies, places } = located(locate, prepared);
  return {
    ...job,
    places,
    workplace:
      workplace ??
      (countrywide && job.fn !== "trades" ? "remote" : UNSAID_WORKPLACE),
    role: [unplaced(job.title, places), department, job.level]
      .join("\t")
      .toLowerCase(),
    salary: salaryOf(pay, { currencies, places }),
  };
};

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
