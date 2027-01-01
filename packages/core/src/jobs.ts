import { Array as Arr, Schema } from "effect";

import {
  CompanyStatus,
  FUNCTIONS,
  GROUPS_PER_PAGE,
  GROUP_ROWS,
  Investor,
  HOURS_PER_DAY,
  epochHour,
  JobFunction,
  LEVELS,
  Level,
  PAGE_SIZE,
  PAY_FLOORS,
  POSTED_DAYS,
  STATUSES,
  Sort,
  UNSAID_WORKPLACE,
  WORKPLACES,
  Workplace,
} from "./domain.ts";
import type { CompanyRef, JobGroups, JobRow } from "./domain.ts";
import {
  atLeast,
  countsIn,
  oneOf,
  passes,
  sift,
  tally,
  through,
} from "./facet.ts";
import type { Facet } from "./facet.ts";
import { hash32, jobKey, companyOfKey } from "./ids.ts";
import { backedBy, investorColumns, investorsOf } from "./investors.ts";
import { listsFrom, startsOf } from "./lists.ts";
import {
  decodePlaces,
  encodePlaces,
  labelsOf,
  labelOf,
  locationOf,
  placedIn,
} from "./places.ts";
import type { Place } from "./places.ts";
import { formatSalary, minimumUsd } from "./salary.ts";
import type { Salary } from "./salary.ts";
import {
  code,
  decodeTable,
  dictionary,
  encodeTable,
  numbers,
  stringAt,
  strings,
  uncode,
} from "./table.ts";
import type { Numbers } from "./table.ts";
import {
  HIT,
  foldable,
  foldedRows,
  latest,
  lazy,
  markPhrase,
  markWords,
} from "./text.ts";
import { Choice } from "./tree.ts";

export const PREF_LISTS = ["saved", "hidden"] as const;

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Literals([0, ...POSTED_DAYS]),
  fn: Schema.Array(JobFunction),
  held: Schema.Array(Schema.String),
  hidden: Schema.Array(Schema.String),
  investors: Schema.Array(Schema.String),
  level: Schema.Array(Level),
  minSalary: Schema.Literals([0, ...PAY_FLOORS]),
  only: Schema.NullOr(Schema.Literals(PREF_LISTS)),
  saved: Schema.Array(Schema.String),
  page: Schema.Int,
  places: Schema.Array(Schema.String),
  q: Schema.String,
  shown: Schema.Record(Schema.String, Schema.Int),
  sort: Sort,
  status: Schema.Array(CompanyStatus),
  workplace: Schema.Array(Workplace),
});
export type JobQuery = typeof JobQuery.Type;

export const ALL_JOBS: JobQuery = {
  company: "",
  days: 0,
  fn: [],
  held: [],
  hidden: [],
  investors: [],
  level: [],
  minSalary: 0,
  only: null,
  saved: [],
  page: 1,
  places: [],
  q: "",
  shown: {},
  sort: "newest",
  status: [],
  workplace: [],
};

export const Overview = Schema.Struct({
  investors: Schema.Array(Investor),
  places: Schema.Array(Choice),
});
export type Overview = typeof Overview.Type;

export interface IndexedCompany extends CompanyRef {
  readonly status: CompanyStatus;
}

export interface IndexedJob {
  readonly company: number;
  readonly fn: JobFunction | null;
  readonly level: Level | null;
  readonly places: readonly Place[];
  readonly postedAtMillis: number | null;
  readonly salary: Salary | null;
  readonly title: string;
  readonly variant?: number;
  readonly workplace: Workplace;
}

const UNDATED = 0;

const keyOf = (
  companySlug: string,
  title: string,
  places: readonly string[],
  variant = 0
) => {
  const key = jobKey(
    companySlug,
    hash32([title, ...places.toSorted()].join("\n"))
  );
  return variant ? `${key}.${variant.toString(36)}` : key;
};

export const keyOfJob = (
  companySlug: string,
  { places, title, variant }: Pick<IndexedJob, "places" | "title" | "variant">
) => keyOf(companySlug, foldable(title), places.map(labelOf), variant);

const hourOf = ({ postedAtMillis }: IndexedJob) =>
  postedAtMillis === null ? UNDATED : epochHour(postedAtMillis);

export const encodeJobIndex = (input: {
  readonly companies: readonly IndexedCompany[];
  readonly investors: readonly Investor[];
  readonly jobs: readonly IndexedJob[];
}) => {
  const jobs = input.jobs.toSorted(
    (a, b) =>
      a.company - b.company ||
      (b.postedAtMillis ?? -1) - (a.postedAtMillis ?? -1)
  );
  const companyJobs = new Uint32Array(input.companies.length);
  for (const { company } of jobs) {
    companyJobs[company] = (companyJobs[company] ?? 0) + 1;
  }
  const salaries = dictionary<Salary | null>(
    (pay) => pay && `${pay.kind} ${pay.currency} ${pay.min} ${pay.max}`
  );
  const salary = Uint32Array.from(jobs, (job) => salaries.id(job.salary));
  const places = encodePlaces(jobs);

  const columns = {
    companyDomain: input.companies.map((company) => company.domain),
    companyJobs,
    companyLogo: Uint32Array.from(input.companies, (company) =>
      Number(company.logo)
    ),
    companyName: input.companies.map((company) => foldable(company.name)),
    companySlug: input.companies.map((company) => company.slug),
    companyStatus: Uint32Array.from(input.companies, (company) =>
      code(STATUSES, company.status)
    ),
    fn: Uint32Array.from(jobs, (job) => code(FUNCTIONS, job.fn)),
    level: Uint32Array.from(jobs, (job) => code(LEVELS, job.level)),
    location: places.location,
    postedGap: Uint32Array.from(jobs, (job, at) => {
      const newer = jobs[at - 1];
      return newer?.company === job.company
        ? hourOf(newer) - hourOf(job)
        : hourOf(job);
    }),
    salary,
    salaryLabel: salaries.values.map(formatSalary),
    salaryMinimum: Uint32Array.from(salaries.values, minimumUsd),
    title: jobs.map((job) => foldable(job.title)),
    variant: Uint32Array.from(jobs, (job) => job.variant ?? 0),
    workplace: Uint32Array.from(jobs, (job) => code(WORKPLACES, job.workplace)),
    ...investorColumns(input.investors, input.companies),
  };

  return encodeTable(
    {
      investors: input.investors,
      places: places.menu,
    } satisfies Overview,
    { ...columns, ...places.columns }
  );
};

const byCompany = (companyJobs: Numbers, postedGap: Numbers) => {
  const company = new Uint32Array(postedGap.length);
  const posted = Uint32Array.from(postedGap);
  const start = startsOf(companyJobs);
  for (const [owner, jobs] of companyJobs.entries()) {
    const first = start[owner] ?? 0;
    const end = first + jobs;
    company.fill(owner, first, end);
    for (let at = first + 1; at < end; at += 1) {
      posted[at] = (posted[at - 1] ?? 0) - (posted[at] ?? 0);
    }
  }
  return { company, posted, start };
};

const postedWithin = (posted: Uint32Array, hour: number) => {
  const reached = new Uint8Array(posted.length);
  for (let at = 0; at < posted.length; at += 1) {
    const age = hour - (posted[at] || -Infinity);
    let steps: number = POSTED_DAYS.length;
    while (age > (POSTED_DAYS[steps - 1] ?? Infinity) * HOURS_PER_DAY) {
      steps -= 1;
    }
    reached[at] = steps;
  }
  return reached;
};

export const decodeJobIndex = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, Overview);
  const title = strings(table, "title");
  const companyName = strings(table, "companyName");
  const companySlug = strings(table, "companySlug");
  const salary = numbers(table, "salary");
  const minima = numbers(table, "salaryMinimum");
  const minimum = (at: number) => minima[salary[at] ?? 0] ?? 0;

  const { company, posted, start } = byCompany(
    numbers(table, "companyJobs"),
    numbers(table, "postedGap")
  );

  return {
    company,
    companyDomain: strings(table, "companyDomain"),
    start,
    rowsByKey: new Map<string, Map<string, number[]>>(),
    companyIndex: lazy(
      () =>
        new Map(
          Array.from({ length: companySlug.count }, (_, index) => [
            stringAt(companySlug, index),
            index,
          ])
        )
    ),
    backers: listsFrom(table, "investors"),
    companyName,
    companyNameFolded: foldedRows(companyName),
    companyLogo: numbers(table, "companyLogo"),
    companySlug,
    companyStatus: numbers(table, "companyStatus"),
    count: title.count,
    fn: numbers(table, "fn"),
    level: numbers(table, "level"),
    location: numbers(table, "location"),
    meta: table.meta,
    payFloor: lazy(() => {
      const reached = new Uint8Array(salary.length);
      for (let at = 0; at < reached.length; at += 1) {
        const pay = minimum(at) / 1000;
        let floors = 0;
        while (pay >= (PAY_FLOORS[floors] ?? Infinity)) {
          floors += 1;
        }
        reached[at] = floors;
      }
      return reached;
    }),
    minimum,
    places: decodePlaces(table),
    posted,
    postedWithin: latest((hour: number) => postedWithin(posted, hour)),
    salary,
    salaryLabel: strings(table, "salaryLabel"),
    title,
    titleFolded: foldedRows(title),
    variant: numbers(table, "variant"),
    workplace: numbers(table, "workplace"),
  };
};

type JobIndex = ReturnType<typeof decodeJobIndex>;

const companyAt = (index: JobIndex, at: number): CompanyRef => ({
  domain: stringAt(index.companyDomain, at),
  investors: investorsOf(index.meta.investors, index.backers, at),
  logo: index.companyLogo[at] === 1,
  name: stringAt(index.companyName, at),
  slug: stringAt(index.companySlug, at),
});

const namedAt = (
  index: JobIndex,
  at: number,
  companySlug: string,
  picked?: Uint8Array
) => {
  const title = stringAt(index.title, at);
  const places = labelsOf(index.places, index.location[at] ?? 0, picked);
  return {
    key: keyOf(companySlug, title, places, index.variant[at]),
    places,
    title,
  };
};

const rowAt = (
  index: JobIndex,
  at: number,
  companySlug: string,
  picked?: Uint8Array
): JobRow => {
  const { key, places, title } = namedAt(index, at, companySlug, picked);
  return {
    key,
    location: locationOf(places),
    posted: index.posted[at] || null,
    salary: stringAt(index.salaryLabel, index.salary[at] ?? 0),
    title,
    requisition: null,
    url: null,
    workplace: uncode(WORKPLACES, index.workplace[at]) ?? UNSAID_WORKPLACE,
  };
};

const facetsOf = (index: JobIndex, query: JobQuery, hour: number) => ({
  ofCompanies: {
    investors: backedBy(
      index.company,
      index.backers,
      index.meta.investors,
      query.investors
    ),
    status: through(
      index.company,
      oneOf(index.companyStatus, STATUSES, query.status)
    ),
  },
  ofJobs: {
    days: atLeast(index.postedWithin(hour), POSTED_DAYS, query.days),
    fn: oneOf(index.fn, FUNCTIONS, query.fn),
    level: oneOf(index.level, LEVELS, query.level),
    pay: atLeast(index.payFloor(), PAY_FLOORS, query.minSalary),
    places: placedIn(index.location, index.places, query.places),
    workplace: oneOf(index.workplace, WORKPLACES, query.workplace),
  },
});

const rowsFor = (index: JobIndex, keys: readonly string[]) => {
  const rows = new Set<number>();
  for (const key of keys) {
    const slug = companyOfKey(key);
    const owner = index.companyIndex().get(slug);
    if (owner === undefined) {
      continue;
    }
    let lookup = index.rowsByKey.get(slug);
    if (!lookup) {
      const start = index.start[owner] ?? 0;
      const length = (index.start[owner + 1] ?? start) - start;
      lookup = Map.groupBy(
        Array.from({ length }, (_, offset) => start + offset),
        (at) => namedAt(index, at, slug).key
      );
      index.rowsByKey.set(slug, lookup);
    }
    for (const at of lookup.get(key) ?? []) {
      rows.add(at);
    }
  }
  return rows;
};

const wordsIn = (index: JobIndex, query: JobQuery) =>
  markWords(query.q, {
    names: index.companyNameFolded(),
    titles: index.titleFolded(),
  });
type Words = ReturnType<typeof wordsIn>;

type Score = (at: number) => number;

const RANK = 2 ** 20;

const scoreFor = (
  index: JobIndex,
  query: JobQuery,
  words: Words
): Score | undefined => {
  if (query.sort === "salary") {
    return index.minimum;
  }
  if (query.sort === "newest" || words.length === 0) {
    return undefined;
  }
  const { offsets } = index.title;
  const phrase =
    words.length > 1 ? markPhrase(index.titleFolded(), query.q) : undefined;
  return (at) => {
    if (words.some(({ titles }) => titles[at] === 0)) {
      return RANK;
    }
    const together = phrase?.[at] ? 2 : 0;
    const whole = words.every(({ titles }) => titles[at] === HIT.whole) ? 1 : 0;
    const length = (offsets[at + 1] ?? 0) - (offsets[at] ?? 0);
    return (2 + together + whole) * RANK - Math.min(RANK - 1, length);
  };
};

const filterLists = (
  index: JobIndex,
  query: JobQuery,
  words: Words,
  facets: readonly Facet[]
) => {
  const owner = query.company
    ? index.companyIndex().get(query.company)
    : undefined;
  const company = query.company
    ? (at: number) => index.company[at] === owner
    : undefined;
  const q = words.length
    ? (at: number) => {
        const employer = index.company[at] ?? 0;
        for (const { names, titles } of words) {
          if (!titles[at] && !names[employer]) {
            return false;
          }
        }
        return true;
      }
    : undefined;
  const saved = rowsFor(index, query.saved);
  const hidden = rowsFor(index, query.hidden);
  const held = rowsFor(index, query.held);
  const selected = query.only ? { saved, hidden }[query.only] : undefined;
  const included = selected
    ? (at: number) => selected.has(at) || held.has(at)
    : undefined;
  const count = (rows: Set<number>) => {
    let total = 0;
    for (const at of rows) {
      if (
        (!q || q(at)) &&
        (!company || company(at)) &&
        facets.every((facet) => passes(facet, at))
      ) {
        total += 1;
      }
    }
    return total;
  };
  return {
    filters: { q, company, only: included },
    keeps:
      hidden.size > 0
        ? (at: number) =>
            !hidden.has(at) || (included ? included(at) : held.has(at))
        : undefined,
    only: { saved: count(saved), hidden: count(hidden) },
  };
};

const matched = (
  index: JobIndex,
  query: JobQuery,
  words: Words,
  { ofCompanies, ofJobs }: ReturnType<typeof facetsOf>
) => {
  const perJob = Object.values(ofJobs);
  const perCompany = Object.values(ofCompanies);
  const hiring: number[] = [];
  const hits = new Uint32Array(index.count);
  const newest = new Uint32Array(index.companySlug.count);
  const totals = new Uint32Array(index.companySlug.count);
  const facets = [...perJob, ...perCompany];
  const { keeps, only, filters } = filterLists(index, query, words, facets);
  let found = 0;
  const without = sift(
    index.count,
    { ...ofJobs, ...ofCompanies, ...filters },
    (at) => {
      const owner = index.company[at] ?? 0;
      hits[found] = at;
      found += 1;
      if (totals[owner] === 0) {
        hiring.push(owner);
        newest[owner] = at;
      }
      totals[owner] = (totals[owner] ?? 0) + 1;
      for (const facet of perJob) {
        tally(facet, at);
      }
    },
    keeps
  );
  for (const { counts } of perCompany) {
    for (const [owner, total] of totals.entries()) {
      counts[owner] = (counts[owner] ?? 0) + total;
    }
  }
  return {
    hiring,
    hits: hits.subarray(0, found),
    newest,
    totals,
    without,
    only,
  };
};

const newestFirst =
  ({ posted }: JobIndex, jobs: Uint32Array) =>
  (one: number, other: number) =>
    (posted[jobs[other] ?? 0] ?? 0) - (posted[jobs[one] ?? 0] ?? 0) ||
    one - other;

const ranked = (index: JobIndex, hits: Uint32Array, score: Score) => {
  const companies = index.companySlug.count;
  const best = new Uint32Array(companies);
  const highest = new Float64Array(companies).fill(Number.NEGATIVE_INFINITY);
  const scores = new Float64Array(index.count);
  for (const at of hits) {
    const owner = index.company[at] ?? 0;
    const mine = score(at);
    scores[at] = mine;
    if (mine > (highest[owner] ?? 0)) {
      highest[owner] = mine;
      best[owner] = at;
    }
  }
  const newer = newestFirst(index, best);
  return {
    companies: (one: number, other: number) =>
      (highest[other] ?? 0) - (highest[one] ?? 0) || newer(one, other),
    rows: (one: number, other: number) =>
      (scores[other] ?? 0) - (scores[one] ?? 0),
  };
};

const grouped = (
  index: JobIndex,
  slug: string,
  matches: readonly number[],
  limit: number,
  picked?: Uint8Array
) => {
  const titles = Map.groupBy(matches, (at) => stringAt(index.title, at));
  return {
    rows: [...titles.values()]
      .filter(Arr.isArrayNonEmpty)
      .slice(0, limit)
      .map(Arr.map((at) => rowAt(index, at, slug, picked))),
    total: titles.size,
  };
};

export const companyPage = (
  index: JobIndex,
  slug: string,
  first: number,
  count: number
) =>
  grouped(
    index,
    slug,
    Array.from({ length: count }, (_, at) => first + at),
    PAGE_SIZE
  );

export const searchJobs = (
  index: JobIndex,
  query: JobQuery,
  hour: number
): JobGroups => {
  const words = wordsIn(index, query);
  const facets = facetsOf(index, query, hour);
  const { hiring, hits, newest, totals, only, without } = matched(
    index,
    query,
    words,
    facets
  );
  const score = scoreFor(index, query, words);
  const order = score && ranked(index, hits, score);
  const first = Math.max(0, query.page - 1) * GROUPS_PER_PAGE;
  const page = hiring
    .toSorted(order?.companies ?? newestFirst(index, newest))
    .slice(first, first + GROUPS_PER_PAGE);
  const placed = new Int32Array(totals.length).fill(-1);
  for (const [place, owner] of page.entries()) {
    placed[owner] = place;
  }
  const rows: number[][] = page.map(() => []);
  for (const at of hits) {
    const place = placed[index.company[at] ?? 0] ?? -1;
    if (place >= 0) {
      rows[place]?.push(at);
    }
  }
  const shown = new Map(Object.entries(query.shown));

  return {
    companies: hiring.length,
    counts: { ...countsIn({ ...facets.ofCompanies, ...facets.ofJobs }), only },
    groups: page.map((owner, place) => {
      const company = companyAt(index, owner);
      const { slug } = company;
      const own = rows[place] ?? [];
      const limit =
        shown.get(slug) ?? (slug === query.company ? PAGE_SIZE : GROUP_ROWS);
      return {
        company,
        ...grouped(
          index,
          slug,
          order ? own.toSorted(order.rows) : own,
          limit,
          facets.ofJobs.places.picked
        ),
      };
    }),
    jobs: hits.length,
    without,
  };
};
