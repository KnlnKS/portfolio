import {
  JobFunction,
  Level,
  UNSAID_WORKPLACE,
  Workplace,
} from "@portfolio/core/domain";
import { classifyFunction } from "@portfolio/core/function";
import { hash32 } from "@portfolio/core/ids";
import type { IndexedJob } from "@portfolio/core/jobs";
import { classifyLevels } from "@portfolio/core/level";
import type { Place } from "@portfolio/core/places";
import { oneLine } from "@portfolio/core/text";
import { namedWorkplace, settledWorkplace } from "@portfolio/core/workplace";
import { Array, DateTime, Option, Schema } from "effect";
import { decodeHTML } from "entities";

import { Location, Pay, unaddressed } from "./ats/connector.ts";
import type { Posting } from "./ats/connector.ts";
import { describedCountry } from "./described-country.ts";
import { plainText } from "./description.ts";
import { postingPay, salaryOf } from "./pay.ts";
import type { Located } from "./places.ts";

const COPIED = /^Copy of | \(copy\)$/gu;
const SEAT =
  /\b(?:[Rr]elocat\w+ to|[Bb]ased in)(?: the)? (\p{Lu}[^()–,;|]*)|(?:[(|–]| -) ?(\p{Lu}[^()–,;|]*?)[ ‑-][Bb]ased\b/u;

const REPORTING_LOCATION =
  /\b[Bb]ased in (\p{Lu}[\p{L} .'-]{1,47}, [A-Z]{2})(?=,? (?:and )?reporting to\b| to (?:own|lead|manage)\b)/u;

const JOB_LOCATION =
  /^Job Location: (\p{Lu}[\p{L} .'-]{1,45}?)(?= About the role:|$)/mu;

const ONSITE_AT =
  /\bwork location:\s*on[- ]?site at ([\p{L} .'-]{2,48}, [A-Z]{2})\b/iu;

const CITY_STATE = String.raw`\p{Lu}[\p{L} .'-]{1,47}, \p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?`;
const MANDATORY_SITE = new RegExp(
  String.raw`\b[Tt]his (?:is an? on[- ]?site (?:position|role|job) in|(?:position|role|job) is not remote, it is (?:on[- ]?site )?located in) (${CITY_STATE}(?: & ${CITY_STATE})?)(?=[*.\n]|$)`,
  "u"
);

const REQUIRED_OFFICE =
  /\b(?:position|role|job) requires (?:5|five) days on[- ]?site in (?:our |the )?([\p{L} .'-]{2,48}, [A-Z]{2}) (?:headquarters|office)\b/iu;

const bare = (name: string | null | undefined) =>
  name ? [unaddressed(name)] : [];

const BASES =
  /\b[Tt]his (?:role|position) is based in ([A-Z][\p{L} -]{1,45}) \(or [^()\n]{1,80}\bsites?, (?:i\.?e\.|e\.?g\.)[,]? ([A-Z][\p{L} ,.-]{1,100})\)/u;

const alternativeLocations = (description: string, place: string | null) => {
  if (
    /\bopen to multiple locations across North America and Europe\b/iu.test(
      description
    )
  ) {
    return ["North America", "Europe"].map(unaddressed);
  }
  const [, base, others] = BASES.exec(description) ?? [];
  return base && others
    ? [base, ...others.split(/, (?:and |or )?/u)].map(unaddressed)
    : bare(describedCountry(description) ?? place);
};

const TITLE_CITY = /(?:, | [–—-] )(\p{Lu}[\p{L} .']{1,44})\)?$/u;
const WORKPLACE_CITY =
  /\((?:[Hh]ybrid|[Oo]n[- ]?site|[Rr]emote), (\p{Lu}[\p{L} .'-]{1,44})\)$/u;
const ROLE_CITY =
  /\b(?:[Bb]ased in |[Aa]s our [^.,\n]{1,80} in )(\p{Lu}[\p{L}'-]*(?: \p{Lu}[\p{L}'-]*){0,3})(?=[.,\s]|$)/gu;
const confirmedCity = (title: string, description: string) => {
  const city = TITLE_CITY.exec(title)?.[1];
  return city &&
    description.includes(city) &&
    [...description.matchAll(ROLE_CITY)].some((match) => match[1] === city)
    ? city
    : undefined;
};

const seatIn = (title: string, description: string) => {
  const [, relocated, based] = SEAT.exec(title) ?? [];
  return bare(
    relocated ??
      based ??
      REPORTING_LOCATION.exec(description)?.[1] ??
      JOB_LOCATION.exec(description)?.[1] ??
      confirmedCity(title, description)
  );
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
  readonly requisition: string;
  readonly role: string;
  readonly url: string;
}

export const Prepared = Schema.Struct({
  department: Schema.String,
  job: Schema.Struct({
    fn: Schema.NullOr(JobFunction),
    level: Level,
    requisition: Schema.String,
    postedAtMillis: Schema.NullOr(Schema.Int),
    title: Schema.String,
    url: Schema.String,
  }),
  locations: Schema.Array(Location),
  otherwiseIn: Schema.Array(Location),
  pay: Schema.Array(Pay),
  seat: Schema.Array(Location),
  workplace: Schema.NullOr(Workplace),
});
type Prepared = typeof Prepared.Type;

const describedFunction = (description: string) => {
  if (/\bcustomer relations agent/iu.test(description)) {
    return "customer";
  }
  return /\bend-to-end sales process\b/iu.test(description) ? "sales" : null;
};

const postedBy = (at: Posting["postedAt"], now: number) =>
  at === undefined
    ? null
    : Option.match(DateTime.make(at), {
        onNone: () => null,
        onSome: (made) => Math.min(now, DateTime.toEpochMillis(made)),
      });

const TWO_OFFICES =
  /\b[Bb]ased in (\p{Lu}[\p{L} .'-]{1,45}) \(or (\p{Lu}[\p{L} .'-]{1,45})\)/u;
const HYBRID_OR_REMOTE =
  /^(\p{Lu}[\p{L} .'-]{1,45}) \([Hh]ybrid\) or (\p{Lu}[\p{L} .'-]{1,45}) \([Rr]emote\)(?= [·|–—-]|$)/mu;

const NO_OPENING =
  /\bthis (?:posting |position |role |job )?is not (?:for (?:an? )?(?:immediate|current) vacancy|an? (?:live job|immediate) opening)\b|\bhiring for this (?:position|role|job) is (?:currently )?(?:paused|on hold)\b/iu;
const NOT_HIRING =
  /\bwe(?: are|['’]re) (?:not (?:currently|actively)|currently not) hiring(?: for this (?:position|role|job)(?: today| at the moment)?(?=\s*[,!.]|$)|\s*(?:[.!]|$)|,? but we(?: are|['’]re) (?:keeping|leaving) this (?:page|posting)| additional [\w -]{2,40}\s*\.\s*if you are interested in joining)/iu;

const readPosting = (posting: Posting) => {
  const description = plainText(posting.description);
  if (NO_OPENING.test(description) || NOT_HIRING.test(description)) {
    return [];
  }
  const title = oneLine(decodeHTML(posting.title)).replaceAll(COPIED, "");
  const option = (city: string, workplace = posting.workplace) => ({
    description,
    posting: { ...posting, locations: bare(city), workplace },
    title,
  });
  if (title.includes(" or ")) {
    const [, first, second] = TWO_OFFICES.exec(description) ?? [];
    if (
      first &&
      second &&
      first !== second &&
      title.includes(`${first} or ${second}`)
    ) {
      return [option(first), option(second)];
    }
  }
  if (description.includes(") or ")) {
    const [, office, remote] = HYBRID_OR_REMOTE.exec(description) ?? [];
    if (office && remote && office !== remote) {
      return [option(office, "hybrid"), option(remote, "remote")];
    }
  }
  return { description, posting, title };
};

const WORKDAY_ID =
  /_((?:JR|R\d*|REQ)_\d+|R\d{1,4}-\d{2}|[A-Z]+-\d+|[\dA-Z]+(?:-[A-Z]+)*-\d{3,}|[A-Z]*\d[\dA-Z]*(?:-JOB)?)(?:-\d+)?$/iu;

const requisitionOf = ({ id, url, requisition }: Posting) => {
  if (requisition) {
    return requisition;
  }
  if (id.startsWith("/job/") && /\.myworkday(?:jobs|site)\.com\//iu.test(url)) {
    return WORKDAY_ID.exec(id)?.[1] ?? id;
  }
  return id || url;
};

export const prepare = (
  postings: readonly Posting[],
  now: number,
  place: string | null = null
): Prepared[] => {
  const read = postings.flatMap(readPosting);
  return Array.zipWith(
    read,
    classifyLevels(read),
    ({ description, posting, title }, level) => {
      const required = REQUIRED_OFFICE.exec(description)?.[1];
      const stated =
        posting.workplace ??
        namedWorkplace(
          title,
          posting.locations.map(({ name }) => name).join(" ")
        );
      const office =
        required ??
        ONSITE_AT.exec(description)?.[1] ??
        MANDATORY_SITE.exec(description)?.[1];
      const department = oneLine(posting.department);
      return {
        department,
        job: {
          fn:
            classifyFunction(title, oneLine(posting.team ?? ""), department) ??
            describedFunction(description),
          level,
          postedAtMillis: postedBy(posting.postedAt, now),
          requisition: requisitionOf(posting),
          title,
          url: posting.url,
        },
        locations: posting.locations,
        otherwiseIn: alternativeLocations(
          description,
          WORKPLACE_CITY.exec(title)?.[1] ?? place
        ),
        pay: postingPay(posting, title, description),
        seat: office ? bare(office) : seatIn(title, description),
        workplace: required
          ? "onsite"
          : settledWorkplace(
              office && stated !== "hybrid" ? "onsite" : stated,
              description,
              title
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

const postedTime = (job: NormalizedJob) => job.postedAtMillis ?? 0;

export const newestOfEach = (jobs: readonly NormalizedJob[]) => {
  const kept: NormalizedJob[] = [];
  for (const group of Map.groupBy(jobs, rowOf).values()) {
    if (group.length === 1) {
      kept.push(...group);
      continue;
    }
    const distinct = new Map<string, NormalizedJob>();
    for (const job of group) {
      const { requisition, fn, level, workplace, salary } = job;
      const key = JSON.stringify([requisition, fn, level, workplace, salary]);
      const previous = distinct.get(key);
      if (!previous || postedTime(job) >= postedTime(previous)) {
        distinct.set(key, job);
      }
    }
    for (const [key, job] of distinct) {
      kept.push(
        distinct.size === 1 ? job : { ...job, variant: hash32(key) || 1 }
      );
    }
  }
  return kept;
};
