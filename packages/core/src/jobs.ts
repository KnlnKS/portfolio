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
import { counted, countedBy, countsOf, wantedIn } from "./facet.ts";
import { companyOfKey, hash32, jobKey } from "./ids.ts";
import {
  countBacked,
  investorMasks,
  investorSlugs,
  markBacked,
} from "./mask.ts";
import {
  countPlaced,
  decodePlaces,
  encodePlaces,
  labelOf,
  labelsOf,
  locationOf,
  setsIn,
} from "./places.ts";
import type { Place } from "./places.ts";
import { formatSalary, usdRate } from "./salary.ts";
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

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Literals([0, ...POSTED_DAYS]),
  fn: Schema.Array(JobFunction),
  hide: Schema.Array(Schema.String),
  investors: Schema.Array(Schema.String),
  level: Schema.Array(Level),
  minSalary: Schema.Literals([0, ...PAY_FLOORS]),
  only: Schema.NullOr(Schema.Array(Schema.String)),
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
  hide: [],
  investors: [],
  level: [],
  minSalary: 0,
  only: null,
  page: 1,
  places: [],
  q: "",
  shown: {},
  sort: "newest",
  status: [],
  workplace: [],
};

export const Overview = Schema.Struct({
  currencies: Schema.Array(Schema.String),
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
  readonly workplace: Workplace;
}

const UNDATED = 0;

const keyOf = (companySlug: string, title: string, places: readonly string[]) =>
  jobKey(companySlug, hash32([title, ...places.toSorted()].join("\n")));

export const keyOfJob = (
  companySlug: string,
  { places, title }: Pick<IndexedJob, "places" | "title">
) => keyOf(companySlug, foldable(title), places.map(labelOf));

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
  const currencies = dictionary();
  const places = encodePlaces(jobs);

  const columns = {
    companyDomain: input.companies.map((company) => company.domain),
    companyInvestors: investorMasks(
      input.investors,
      input.companies.map((company) => company.investors)
    ),
    companyJobs,
    companyLogo: Uint32Array.from(input.companies, (company) =>
      Number(company.logo)
    ),
    companyName: input.companies.map((company) => foldable(company.name)),
    companySlug: input.companies.map((company) => company.slug),
    companyStatus: Uint32Array.from(input.companies, (company) =>
      code(STATUSES, company.status)
    ),
    currency: Uint32Array.from(jobs, (job) =>
      job.salary ? currencies.id(job.salary.currency) : 0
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
    salaryMax: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.max ?? 0) / 1000)
    ),
    salaryMin: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.min ?? 0) / 1000)
    ),
    title: jobs.map((job) => foldable(job.title)),
    workplace: Uint32Array.from(jobs, (job) => code(WORKPLACES, job.workplace)),
  };

  return encodeTable(
    {
      currencies: currencies.values(),
      investors: input.investors,
      places: places.menu,
    } satisfies Overview,
    { ...columns, ...places.columns }
  );
};

const inUsd = (
  { currencies }: Overview,
  currency: Numbers,
  amounts: Numbers,
  otherwise: Numbers
) => {
  const rates = currencies.map(usdRate);
  return (at: number) =>
    (amounts[at] || otherwise[at] || 0) * (rates[currency[at] ?? 0] ?? 0);
};

const byCompany = (companyJobs: Numbers, postedGap: Numbers) => {
  const company = new Uint32Array(postedGap.length);
  const posted = Uint32Array.from(postedGap);
  let first = 0;
  for (const [owner, jobs] of companyJobs.entries()) {
    const end = first + jobs;
    company.fill(owner, first, end);
    for (let at = first + 1; at < end; at += 1) {
      posted[at] = (posted[at - 1] ?? 0) - (posted[at] ?? 0);
    }
    first = end;
  }
  return { company, posted };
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
  const currency = numbers(table, "currency");
  const salaryMax = numbers(table, "salaryMax");
  const salaryMin = numbers(table, "salaryMin");

  const { company, posted } = byCompany(
    numbers(table, "companyJobs"),
    numbers(table, "postedGap")
  );

  return {
    company,
    companyDomain: strings(table, "companyDomain"),
    companyIndex: lazy(
      () =>
        new Map(
          Array.from({ length: companySlug.count }, (_, index) => [
            stringAt(companySlug, index),
            index,
          ])
        )
    ),
    companyInvestors: numbers(table, "companyInvestors"),
    companyName,
    companyNameFolded: foldedRows(companyName),
    companyLogo: numbers(table, "companyLogo"),
    companySlug,
    companyStatus: numbers(table, "companyStatus"),
    count: title.count,
    currency,
    fn: numbers(table, "fn"),
    level: numbers(table, "level"),
    location: numbers(table, "location"),
    meta: table.meta,
    payFloor: lazy(() => {
      const most = inUsd(table.meta, currency, salaryMax, salaryMin);
      const reached = new Uint8Array(currency.length);
      for (let at = 0; at < reached.length; at += 1) {
        const pay = most(at);
        let floors = 0;
        while (pay >= (PAY_FLOORS[floors] ?? Infinity)) {
          floors += 1;
        }
        reached[at] = floors;
      }
      return reached;
    }),
    places: decodePlaces(table),
    posted,
    postedWithin: latest((hour: number) => postedWithin(posted, hour)),
    salaryMax,
    salaryMin,
    title,
    titleFolded: foldedRows(title),
    workplace: numbers(table, "workplace"),
  };
};

type JobIndex = ReturnType<typeof decodeJobIndex>;

const companyAt = (index: JobIndex, at: number): CompanyRef => ({
  domain: stringAt(index.companyDomain, at),
  investors: investorSlugs(index.meta.investors, index.companyInvestors, at),
  logo: index.companyLogo[at] === 1,
  name: stringAt(index.companyName, at),
  slug: stringAt(index.companySlug, at),
});

const namedAt = (index: JobIndex, at: number, companySlug: string) => {
  const title = stringAt(index.title, at);
  const places = labelsOf(index.places, index.location[at] ?? 0);
  return { key: keyOf(companySlug, title, places), places, title };
};

const rowAt = (index: JobIndex, at: number, companySlug: string): JobRow => {
  const { key, places, title } = namedAt(index, at, companySlug);
  return {
    key,
    location: locationOf(places),
    posted: index.posted[at] || null,
    salary: formatSalary(
      index.salaryMin[at] ?? 0,
      index.salaryMax[at] ?? 0,
      index.meta.currencies[index.currency[at] ?? 0] ?? ""
    ),
    title,
    url: null,
    workplace: uncode(WORKPLACES, index.workplace[at]) ?? UNSAID_WORKPLACE,
  };
};

type Check = (at: number, owner: number) => boolean;

interface Facet {
  readonly codes: ArrayLike<number>;
  readonly counts: Uint32Array;
  readonly passing: Uint8Array | undefined;
}

const ofJob = <A>(
  codes: Numbers,
  values: readonly A[],
  selected: readonly A[]
): Facet => ({
  codes,
  counts: new Uint32Array(values.length + 1),
  passing: wantedIn(values, selected),
});

const facetsOf = (index: JobIndex, query: JobQuery, hour: number) => {
  const ofCompany = (passing: Uint8Array | undefined): Facet => ({
    codes: index.company,
    counts: new Uint32Array(index.companySlug.count),
    passing,
  });
  const status = wantedIn(STATUSES, query.status);
  return {
    days: ofJob(
      index.postedWithin(hour),
      POSTED_DAYS,
      POSTED_DAYS.filter((days) => days <= query.days)
    ),
    fn: ofJob(index.fn, FUNCTIONS, query.fn),
    investors: ofCompany(
      markBacked(index.meta.investors, index.companyInvestors, query.investors)
    ),
    level: ofJob(index.level, LEVELS, query.level),
    pay: ofJob(
      index.payFloor(),
      PAY_FLOORS,
      query.minSalary === 0
        ? []
        : PAY_FLOORS.filter((floor) => floor >= query.minSalary)
    ),
    places: {
      codes: index.location,
      counts: new Uint32Array(index.places.start.length - 1),
      passing:
        query.places.length > 0
          ? setsIn(index.places, query.places)
          : undefined,
    },
    status: ofCompany(
      status &&
        Uint8Array.from(index.companyStatus, (kind) => status[kind] ?? 0)
    ),
    workplace: ofJob(index.workplace, WORKPLACES, query.workplace),
  };
};

const tally = ({ codes, counts }: Facet, at: number) => {
  const slot = codes[at] ?? 0;
  counts[slot] = (counts[slot] ?? 0) + 1;
};

const countedFrom = (steps: readonly number[], counts: Uint32Array) => {
  const sums = [...counts];
  for (let at = sums.length - 2; at >= 0; at -= 1) {
    sums[at] = (sums[at] ?? 0) + (sums[at + 1] ?? 0);
  }
  return countsOf(["", ...steps], sums);
};

const keyedIn = (index: JobIndex, keys: readonly string[]): Check => {
  const wanted = new Set(keys);
  const slugs = new Map(
    keys.map(companyOfKey).map((slug) => [index.companyIndex().get(slug), slug])
  );
  return (at, owner) => {
    const slug = slugs.get(owner);
    return slug !== undefined && wanted.has(namedAt(index, at, slug).key);
  };
};

const wordsIn = (index: JobIndex, query: JobQuery) =>
  markWords(query.q, {
    names: index.companyNameFolded(),
    titles: index.titleFolded(),
  });
type Words = ReturnType<typeof wordsIn>;

const checksFor = (index: JobIndex, query: JobQuery, words: Words): Check[] => {
  const checks: Check[] = words.map(
    ({ names, titles }) =>
      (at, owner) =>
        titles[at] !== 0 || names[owner] !== 0
  );

  if (query.company) {
    const company = index.companyIndex().get(query.company);
    checks.push((_, owner) => owner === company);
  }
  if (query.only) {
    checks.push(keyedIn(index, query.only));
  }
  if (query.hide.length > 0) {
    const hidden = keyedIn(index, query.hide);
    checks.push((at, owner) => !hidden(at, owner));
  }
  return checks;
};

type Score = (at: number) => number;

const RANK = 2 ** 20;

const scoreFor = (
  index: JobIndex,
  query: JobQuery,
  words: Words
): Score | undefined => {
  if (query.sort === "salary") {
    const { currency, meta, salaryMax, salaryMin } = index;
    const least = inUsd(meta, currency, salaryMin, salaryMax);
    return (at) => Math.round(least(at));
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

const matched = (
  index: JobIndex,
  checks: readonly Check[],
  facets: ReturnType<typeof facetsOf>
) => {
  const ofJobs = [
    facets.days,
    facets.fn,
    facets.level,
    facets.pay,
    facets.places,
    facets.workplace,
  ];
  const ofCompanies = [facets.investors, facets.status];
  const narrowing = [...ofJobs, ...ofCompanies].filter(
    ({ passing }) => passing !== undefined
  );
  const hiring: number[] = [];
  const hits = new Uint32Array(index.count);
  const newest = new Uint32Array(index.companySlug.count);
  const totals = new Uint32Array(index.companySlug.count);
  let found = 0;

  for (let at = 0; at < index.count; at += 1) {
    const owner = index.company[at] ?? 0;
    if (checks.every((check) => check(at, owner))) {
      let missed: Facet | undefined;
      let misses = 0;
      for (const facet of narrowing) {
        if (facet.passing?.[facet.codes[at] ?? 0] !== 1) {
          missed = facet;
          misses += 1;
        }
      }
      if (misses === 0) {
        hits[found] = at;
        found += 1;
        if (totals[owner] === 0) {
          hiring.push(owner);
          newest[owner] = at;
        }
        totals[owner] = (totals[owner] ?? 0) + 1;
        for (const facet of ofJobs) {
          tally(facet, at);
        }
      } else if (misses === 1 && missed) {
        tally(missed, at);
      }
    }
  }
  for (const { counts } of ofCompanies) {
    for (const [owner, total] of totals.entries()) {
      counts[owner] = (counts[owner] ?? 0) + total;
    }
  }
  return { hiring, hits: hits.subarray(0, found), newest, totals };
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

export const searchJobs = (
  index: JobIndex,
  query: JobQuery,
  hour: number
): JobGroups => {
  const words = wordsIn(index, query);
  const facets = facetsOf(index, query, hour);
  const { hiring, hits, newest, totals } = matched(
    index,
    checksFor(index, query, words),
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
    counts: {
      days: countedFrom(POSTED_DAYS, facets.days.counts),
      fn: counted(FUNCTIONS, facets.fn.counts),
      investors: countBacked(
        index.meta.investors,
        index.companyInvestors,
        facets.investors.counts
      ),
      level: counted(LEVELS, facets.level.counts),
      pay: countedFrom(PAY_FLOORS, facets.pay.counts),
      places: countPlaced(index.places, facets.places.counts),
      status: countedBy(STATUSES, index.companyStatus, facets.status.counts),
      workplace: counted(WORKPLACES, facets.workplace.counts),
    },
    groups: page.map((owner, place) => {
      const company = companyAt(index, owner);
      const { slug } = company;
      const own = rows[place] ?? [];
      const titles = Map.groupBy(order ? own.toSorted(order.rows) : own, (at) =>
        stringAt(index.title, at)
      );
      return {
        company,
        rows: [...titles.values()]
          .filter(Arr.isArrayNonEmpty)
          .slice(
            0,
            shown.get(slug) ?? (slug === query.company ? PAGE_SIZE : GROUP_ROWS)
          )
          .map(Arr.map((at) => rowAt(index, at, slug))),
        total: titles.size,
      };
    }),
    jobs: hits.length,
  };
};
