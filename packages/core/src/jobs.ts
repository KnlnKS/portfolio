import { Schema } from "effect";

import {
  FUNCTIONS,
  Investor,
  JobFunction,
  LEVELS,
  Level,
  JobRow,
  PAGE_SIZE,
  WORKPLACES,
  Workplace,
  paged,
} from "./domain.ts";
import type { CompanyRef } from "./domain.ts";
import { jobKey, parseJobKey } from "./ids.ts";
import { bitmask, investorMask, investorSlugs } from "./mask.ts";
import { formatSalary, usdRate } from "./salary.ts";
import type { Salary } from "./salary.ts";
import {
  decodeTable,
  encodeTable,
  stringAt,
  strings,
  u16,
  u32,
  u8,
} from "./table.ts";
import { foldable, lazy, markHits, tokens } from "./text.ts";

const TOP_LOCATIONS = 60;

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Int,
  fn: Schema.Array(JobFunction),
  hide: Schema.Array(Schema.String),
  investors: Schema.Array(Schema.String),
  level: Schema.Array(Level),
  location: Schema.String,
  /** 0 = any, 1 = salary listed, otherwise a floor in thousands of USD. */
  minSalary: Schema.Int,
  only: Schema.NullOr(Schema.Array(Schema.String)),
  page: Schema.Int,
  q: Schema.String,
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
  location: "",
  minSalary: 0,
  only: null,
  page: 1,
  q: "",
  workplace: [],
};

export const IndexMeta = Schema.Struct({
  currencies: Schema.Array(Schema.String),
  investors: Schema.Array(Investor),
  syncedAt: Schema.String,
  topLocations: Schema.Array(Schema.String),
});
export type IndexMeta = typeof IndexMeta.Type;

/** What the landing pages render before the index itself has loaded. */
export const Overview = Schema.Struct({
  companies: Schema.Int,
  investors: Schema.Array(
    Schema.Struct({
      ...Investor.fields,
      companies: Schema.Int,
      jobs: Schema.Int,
    })
  ),
  jobs: paged(JobRow),
  meta: IndexMeta,
});
export type Overview = typeof Overview.Type;

export interface IndexedJob {
  readonly company: number;
  readonly fn: JobFunction | null;
  readonly id: number;
  readonly level: Level | null;
  readonly location: string;
  /** Days since the Unix epoch. */
  readonly posted: number;
  readonly salary: Salary | null;
  readonly title: string;
  readonly workplace: Workplace | null;
}

// Enum columns store 0 for "unknown" and `index + 1` otherwise.
const code = <A>(values: readonly A[], value: A | null) =>
  value === null ? 0 : values.indexOf(value) + 1;
const uncode = <A>(values: readonly A[], stored: number | undefined) =>
  values[(stored ?? 0) - 1] ?? null;

const dictionary = () => {
  const ids = new Map<string, number>();
  return {
    id: (value: string) =>
      ids.get(value) ?? ids.set(value, ids.size).get(value) ?? 0,
    values: () => [...ids.keys()],
  };
};

const mostCommon = (values: readonly string[], limit: number) => {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts]
    .toSorted((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value]) => value);
};

export const encodeJobIndex = (input: {
  readonly companies: readonly CompanyRef[];
  readonly investors: readonly Investor[];
  readonly jobs: readonly IndexedJob[];
  readonly syncedAt: string;
}) => {
  const jobs = input.jobs.toSorted((a, b) => b.posted - a.posted);
  const locations = dictionary();
  const currencies = dictionary();

  const columns = {
    company: Uint16Array.from(jobs, (job) => job.company),
    companyDomain: input.companies.map((company) => company.domain),
    companyInvestors: Uint32Array.from(input.companies, (company) =>
      investorMask(input.investors, company.investors)
    ),
    companyName: input.companies.map((company) => foldable(company.name)),
    companySlug: input.companies.map((company) => company.slug),
    currency: Uint8Array.from(jobs, (job) =>
      job.salary ? currencies.id(job.salary.currency) : 0
    ),
    fn: Uint8Array.from(jobs, (job) => code(FUNCTIONS, job.fn)),
    id: Uint32Array.from(jobs, (job) => job.id),
    level: Uint8Array.from(jobs, (job) => code(LEVELS, job.level)),
    location: Uint32Array.from(jobs, (job) =>
      locations.id(foldable(job.location))
    ),
    posted: Uint16Array.from(jobs, (job) => job.posted),
    salaryMax: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.max ?? 0) / 1000)
    ),
    salaryMin: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.min ?? 0) / 1000)
    ),
    title: jobs.map((job) => foldable(job.title)),
    workplace: Uint8Array.from(jobs, (job) => code(WORKPLACES, job.workplace)),
  };

  return encodeTable(
    {
      currencies: currencies.values(),
      investors: input.investors,
      syncedAt: input.syncedAt,
      topLocations: mostCommon(
        jobs.map((job) => job.location).filter(Boolean),
        TOP_LOCATIONS
      ),
    } satisfies IndexMeta,
    { ...columns, locations: locations.values() }
  );
};

export const decodeJobIndex = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, IndexMeta);
  const title = strings(table, "title");
  const locations = strings(table, "locations");
  const companyName = strings(table, "companyName");
  const companySlug = strings(table, "companySlug");

  return {
    company: u16(table, "company"),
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
    companyInvestors: u32(table, "companyInvestors"),
    companyName,
    companyNameLower: lazy(() => companyName.text.toLowerCase()),
    companySlug,
    count: title.count,
    currency: u8(table, "currency"),
    fn: u8(table, "fn"),
    id: u32(table, "id"),
    level: u8(table, "level"),
    location: u32(table, "location"),
    locations,
    locationsLower: lazy(() => locations.text.toLowerCase()),
    meta: table.meta,
    posted: u16(table, "posted"),
    salaryMax: u32(table, "salaryMax"),
    salaryMin: u32(table, "salaryMin"),
    title,
    titleLower: lazy(() => title.text.toLowerCase()),
    workplace: u8(table, "workplace"),
  };
};

export type JobIndex = ReturnType<typeof decodeJobIndex>;

export const companyAt = (index: JobIndex, at: number): CompanyRef => ({
  domain: stringAt(index.companyDomain, at),
  investors: investorSlugs(
    index.meta.investors,
    index.companyInvestors[at] ?? 0
  ),
  name: stringAt(index.companyName, at),
  slug: stringAt(index.companySlug, at),
});

const rowAt = (index: JobIndex, at: number, today: number): JobRow => {
  const company = companyAt(index, index.company[at] ?? 0);
  return {
    age: Math.max(0, today - (index.posted[at] ?? today)),
    company,
    fn: uncode(FUNCTIONS, index.fn[at]),
    key: jobKey(company.slug, index.id[at] ?? 0),
    level: uncode(LEVELS, index.level[at]),
    location: stringAt(index.locations, index.location[at] ?? 0),
    salary: formatSalary(
      index.salaryMin[at] ?? 0,
      index.salaryMax[at] ?? 0,
      index.meta.currencies[index.currency[at] ?? 0] ?? ""
    ),
    title: stringAt(index.title, at),
    workplace: uncode(WORKPLACES, index.workplace[at]),
  };
};

type Check = (at: number, owner: number) => boolean;

const oneOf = <A>(
  column: Uint8Array,
  values: readonly A[],
  selected: readonly A[]
): Check | undefined => {
  const mask = bitmask(selected.map((value) => code(values, value)));
  return mask === 0
    ? undefined
    : (at) => (mask & (1 << (column[at] ?? 0))) !== 0;
};

// A posting is identified across snapshots by (company, id); packing both into
// one float keeps the saved/hidden checks to a single Set lookup per row.
const pack = (owner: number, id: number) => owner * 2 ** 32 + id;

const packKeys = (index: JobIndex, keys: readonly string[]) =>
  new Set(
    keys.flatMap((key) => {
      const { companySlug, id } = parseJobKey(key);
      const owner = index.companyIndex().get(companySlug);
      return owner === undefined ? [] : [pack(owner, id)];
    })
  );

// Only the filters a query actually uses become checks, so the common
// unfiltered scan does no per-row work at all.
const checksFor = (index: JobIndex, query: JobQuery): Check[] => {
  const checks: (Check | undefined)[] = [
    oneOf(index.workplace, WORKPLACES, query.workplace),
    oneOf(index.fn, FUNCTIONS, query.fn),
    oneOf(index.level, LEVELS, query.level),
  ];

  if (query.company) {
    const company = index.companyIndex().get(query.company);
    checks.push((_, owner) => owner === company);
  }
  const investors = investorMask(index.meta.investors, query.investors);
  if (investors !== 0) {
    checks.push(
      (_, owner) => (investors & (index.companyInvestors[owner] ?? 0)) !== 0
    );
  }
  if (query.minSalary === 1) {
    checks.push((at) => index.salaryMax[at] !== 0);
  } else if (query.minSalary > 1) {
    const rates = index.meta.currencies.map(usdRate);
    checks.push(
      (at) =>
        (index.salaryMax[at] ?? 0) * (rates[index.currency[at] ?? 0] ?? 0) >=
        query.minSalary
    );
  }
  const place = query.location.trim().toLowerCase();
  if (place) {
    const hits = markHits(index.locationsLower(), index.locations, place);
    checks.push((at) => hits[index.location[at] ?? 0] === 1);
  }
  if (query.only) {
    const only = packKeys(index, query.only);
    checks.push((at, owner) => only.has(pack(owner, index.id[at] ?? 0)));
  }
  if (query.hide.length > 0) {
    const hide = packKeys(index, query.hide);
    checks.push((at, owner) => !hide.has(pack(owner, index.id[at] ?? 0)));
  }
  for (const needle of tokens(query.q)) {
    const titles = markHits(index.titleLower(), index.title, needle);
    const names = markHits(index.companyNameLower(), index.companyName, needle);
    checks.push((at, owner) => titles[at] === 1 || names[owner] === 1);
  }

  return checks.filter((check) => check !== undefined);
};

/** Filters the whole index in one pass; rows are stored newest first. */
export const searchJobs = (index: JobIndex, query: JobQuery, today: number) => {
  const checks = checksFor(index, query);
  const oldest = query.days > 0 ? today - query.days : 0;
  const first = Math.max(0, query.page - 1) * PAGE_SIZE;
  const rows: JobRow[] = [];
  let total = 0;

  for (let at = 0; at < index.count; at += 1) {
    if ((index.posted[at] ?? 0) < oldest) {
      break;
    }
    const owner = index.company[at] ?? 0;
    if (checks.every((check) => check(at, owner))) {
      if (total >= first && rows.length < PAGE_SIZE) {
        rows.push(rowAt(index, at, today));
      }
      total += 1;
    }
  }

  return { rows, total };
};
