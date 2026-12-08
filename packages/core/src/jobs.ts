import { Schema } from "effect";

import {
  FUNCTIONS,
  GROUPS_PER_PAGE,
  GROUP_ROWS,
  Investor,
  epochDay,
  JobFunction,
  LEVELS,
  Level,
  PAGE_SIZE,
  WORKPLACES,
  Workplace,
} from "./domain.ts";
import type { CompanyRef, JobGroups, JobRow } from "./domain.ts";
import { jobKey, parseJobKey } from "./ids.ts";
import { bitmask, investorMask, investorSlugs } from "./mask.ts";
import {
  PlaceChoice,
  decodePlaces,
  encodePlaces,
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
  stringAt,
  strings,
  u16,
  u32,
  u8,
  uncode,
} from "./table.ts";
import { foldable, lazy, markHits, tokens } from "./text.ts";

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Int,
  fn: Schema.Array(JobFunction),
  hide: Schema.Array(Schema.String),
  investors: Schema.Array(Schema.String),
  level: Schema.Array(Level),
  minSalary: Schema.Int,
  only: Schema.NullOr(Schema.Array(Schema.String)),
  page: Schema.Int,
  places: Schema.Array(Schema.String),
  q: Schema.String,
  shown: Schema.Record(Schema.String, Schema.Int),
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
  workplace: [],
};

const IndexMeta = Schema.Struct({
  currencies: Schema.Array(Schema.String),
  investors: Schema.Array(Investor),
  syncedAt: Schema.String,
  places: Schema.Array(PlaceChoice),
});
type IndexMeta = typeof IndexMeta.Type;

export const Overview = Schema.Struct({
  companies: Schema.Int,
  investors: Schema.Array(
    Schema.Struct({
      ...Investor.fields,
      companies: Schema.Int,
      jobs: Schema.Int,
    })
  ),
  meta: IndexMeta,
});
export type Overview = typeof Overview.Type;

export interface IndexedJob {
  readonly company: number;
  readonly fn: JobFunction | null;
  readonly id: number;
  readonly level: Level | null;
  readonly places: readonly Place[];
  readonly postedAtMillis: number;
  readonly salary: Salary | null;
  readonly title: string;
  readonly workplace: Workplace | null;
}

const MAX_COMPANIES = 2 ** 16;

export const encodeJobIndex = (input: {
  readonly companies: readonly CompanyRef[];
  readonly investors: readonly Investor[];
  readonly jobs: readonly IndexedJob[];
  readonly syncedAt: string;
}) => {
  if (input.companies.length > MAX_COMPANIES) {
    throw new RangeError(
      `${input.companies.length} hiring companies do not fit the 16-bit company column. Larger indexes wrap onto the first companies. Fix: widen the column to 32 bits.`
    );
  }
  const jobs = input.jobs.toSorted(
    (a, b) => b.postedAtMillis - a.postedAtMillis
  );
  const currencies = dictionary();
  const places = encodePlaces(jobs);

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
    location: places.location,
    posted: Uint16Array.from(jobs, (job) => epochDay(job.postedAtMillis)),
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
      places: places.menu,
    } satisfies IndexMeta,
    { ...columns, ...places.columns }
  );
};

export const decodeJobIndex = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, IndexMeta);
  const title = strings(table, "title");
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
    meta: table.meta,
    places: decodePlaces(table),
    posted: u16(table, "posted"),
    salaryMax: u32(table, "salaryMax"),
    salaryMin: u32(table, "salaryMin"),
    title,
    titleLower: lazy(() => title.text.toLowerCase()),
    workplace: u8(table, "workplace"),
  };
};

type JobIndex = ReturnType<typeof decodeJobIndex>;

const companyAt = (index: JobIndex, at: number): CompanyRef => ({
  domain: stringAt(index.companyDomain, at),
  investors: investorSlugs(
    index.meta.investors,
    index.companyInvestors[at] ?? 0
  ),
  name: stringAt(index.companyName, at),
  slug: stringAt(index.companySlug, at),
});

const rowAt = (
  index: JobIndex,
  at: number,
  companySlug: string,
  today: number
): JobRow => ({
  age: Math.max(0, today - (index.posted[at] ?? today)),
  fn: uncode(FUNCTIONS, index.fn[at]),
  key: jobKey(companySlug, index.id[at] ?? 0),
  level: uncode(LEVELS, index.level[at]),
  location: locationOf(index.places, index.location[at] ?? 0),
  salary: formatSalary(
    index.salaryMin[at] ?? 0,
    index.salaryMax[at] ?? 0,
    index.meta.currencies[index.currency[at] ?? 0] ?? ""
  ),
  title: stringAt(index.title, at),
  workplace: uncode(WORKPLACES, index.workplace[at]),
});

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

const pack = (owner: number, id: number) => owner * 2 ** 32 + id;

const packKeys = (index: JobIndex, keys: readonly string[]) =>
  new Set(
    keys.flatMap((key) => {
      const { companySlug, id } = parseJobKey(key);
      const owner = index.companyIndex().get(companySlug);
      return owner === undefined ? [] : [pack(owner, id)];
    })
  );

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
  if (query.minSalary > 0) {
    const rates = index.meta.currencies.map(usdRate);
    checks.push(
      (at) =>
        (index.salaryMax[at] ?? 0) * (rates[index.currency[at] ?? 0] ?? 0) >=
        query.minSalary
    );
  }
  if (query.places.length > 0) {
    const hits = setsIn(index.places, index.meta.places, query.places);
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

export const searchJobs = (
  index: JobIndex,
  query: JobQuery,
  today: number
): JobGroups => {
  const checks = checksFor(index, query);
  const oldest = query.days > 0 ? today - query.days : 0;
  const first = Math.max(0, query.page - 1) * GROUPS_PER_PAGE;
  const shown = new Map(Object.entries(query.shown));
  const rowsFor = (slug: string) =>
    shown.get(slug) ?? (slug === query.company ? PAGE_SIZE : GROUP_ROWS);
  const rank = new Map<number, number>();
  const groups: { company: CompanyRef; rows: JobRow[]; total: number }[] = [];
  let jobs = 0;

  for (let at = 0; at < index.count; at += 1) {
    if ((index.posted[at] ?? 0) < oldest) {
      break;
    }
    const owner = index.company[at] ?? 0;
    if (checks.every((check) => check(at, owner))) {
      jobs += 1;
      const seen = rank.get(owner) ?? rank.size;
      if (seen === rank.size) {
        rank.set(owner, seen);
        if (seen >= first && groups.length < GROUPS_PER_PAGE) {
          groups.push({ company: companyAt(index, owner), rows: [], total: 0 });
        }
      }
      const group = groups[seen - first];
      if (group) {
        const { slug } = group.company;
        group.total += 1;
        if (group.rows.length < rowsFor(slug)) {
          group.rows.push(rowAt(index, at, slug, today));
        }
      }
    }
  }

  return { companies: rank.size, groups, jobs };
};
