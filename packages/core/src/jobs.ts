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
import { formatSalary, usdRate } from "./salary.ts";
import type { Salary } from "./salary.ts";
import {
  code,
  decodeTable,
  encodeTable,
  stringAt,
  strings,
  u16,
  u32,
  u8,
  uncode,
} from "./table.ts";
import type { Strings } from "./table.ts";
import {
  foldable,
  lazy,
  markHits,
  searchable,
  searchableColumn,
  tokens,
} from "./text.ts";

const TOP_PLACES = 100;
const SHOWN_PLACES = 3;

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Int,
  fn: Schema.Array(JobFunction),
  hide: Schema.Array(Schema.String),
  investors: Schema.Array(Schema.String),
  level: Schema.Array(Level),
  location: Schema.String,
  minSalary: Schema.Int,
  only: Schema.NullOr(Schema.Array(Schema.String)),
  page: Schema.Int,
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
  location: "",
  minSalary: 0,
  only: null,
  page: 1,
  q: "",
  shown: {},
  workplace: [],
};

const IndexMeta = Schema.Struct({
  currencies: Schema.Array(Schema.String),
  investors: Schema.Array(Investor),
  syncedAt: Schema.String,
  topPlaces: Schema.Array(Schema.String),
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

export type Place = readonly string[];

export interface Alias {
  readonly name: string;
  readonly place: Place;
}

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

const dictionary = () => {
  const ids = new Map<string, number>();
  return {
    id: (value: string) =>
      ids.get(value) ?? ids.set(value, ids.size).get(value) ?? 0,
    values: () => [...ids.keys()],
  };
};

const placeDictionary = () => {
  const paths = dictionary();
  const label: string[] = [];
  const parent: number[] = [];
  const id = (path: Place): number => {
    const above = path.length > 1 ? id(path.slice(0, -1)) + 1 : 0;
    const at = paths.id(path.join("\n"));
    if (at === label.length) {
      label.push(path.at(-1) ?? "");
      parent.push(above);
    }
    return at;
  };
  return { id, label, parent };
};

const setDictionary = () => {
  const sets = dictionary();
  const start = [0];
  const members: number[] = [];
  const id = (set: readonly number[]) => {
    const at = sets.id(set.join(","));
    if (at === start.length - 1) {
      members.push(...set);
      start.push(members.length);
    }
    return at;
  };
  return { id, members, start };
};

const withAncestors = (parent: readonly number[], set: readonly number[]) => {
  const reached = new Set<number>();
  for (const place of set) {
    for (let at = place + 1; at > 0 && !reached.has(at - 1);) {
      reached.add(at - 1);
      at = parent[at - 1] ?? 0;
    }
  }
  return reached;
};

const wordsOf = (text: string) =>
  ` ${searchable(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(" ")} `;

const usefulAliases = (
  places: ReturnType<typeof placeDictionary>,
  aliases: readonly Alias[]
) => {
  const named = aliases.map(({ name, place }) => ({
    at: places.id(place),
    key: searchable(name),
  }));
  const words = places.label.map(wordsOf);
  return named.filter(
    ({ at, key }) =>
      !searchable(places.label[at] ?? "").includes(key) &&
      !words.some(
        (label, other) =>
          label.includes(` ${key} `) &&
          !withAncestors(places.parent, [other]).has(at)
      )
  );
};

const busiest = (
  places: ReturnType<typeof placeDictionary>,
  sets: readonly (readonly number[])[]
) => {
  const jobs = new Uint32Array(places.label.length);
  for (const set of sets) {
    for (const place of withAncestors(places.parent, set)) {
      jobs[place] = (jobs[place] ?? 0) + 1;
    }
  }
  return places.label
    .map((label, at) => ({ jobs: jobs[at] ?? 0, label }))
    .toSorted((a, b) => b.jobs - a.jobs)
    .slice(0, TOP_PLACES)
    .map(({ label }) => label);
};

export const encodeJobIndex = (input: {
  readonly aliases: readonly Alias[];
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
  const places = placeDictionary();
  const sets = setDictionary();
  const currencies = dictionary();
  const placesOf = jobs.map((job) => job.places.map(places.id));
  const aliases = usefulAliases(places, input.aliases);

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
    location: Uint32Array.from(placesOf, sets.id),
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
      topPlaces: busiest(places, placesOf),
    } satisfies IndexMeta,
    {
      ...columns,
      alias: aliases.map(({ key }) => key),
      aliasPlace: Uint32Array.from(aliases, ({ at }) => at),
      place: places.label,
      placeParent: Uint32Array.from(places.parent),
      setMembers: Uint32Array.from(sets.members),
      setStart: Uint32Array.from(sets.start),
    }
  );
};

export const decodeJobIndex = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, IndexMeta);
  const title = strings(table, "title");
  const place = strings(table, "place");
  const companyName = strings(table, "companyName");
  const companySlug = strings(table, "companySlug");

  return {
    alias: strings(table, "alias"),
    aliasPlace: u32(table, "aliasPlace"),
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
    place,
    placeSearch: lazy(() => searchableColumn(place)),
    placeParent: u32(table, "placeParent"),
    posted: u16(table, "posted"),
    salaryMax: u32(table, "salaryMax"),
    salaryMin: u32(table, "salaryMin"),
    setMembers: u32(table, "setMembers"),
    setStart: u32(table, "setStart"),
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

const membersOf = (index: JobIndex, set: number) =>
  index.setMembers.subarray(index.setStart[set], index.setStart[set + 1]);

const locationOf = (index: JobIndex, set: number) => {
  const labels = [...membersOf(index, set)].map((place) =>
    stringAt(index.place, place)
  );
  const more = labels.length - SHOWN_PLACES;
  return [
    ...labels.slice(0, SHOWN_PLACES),
    ...(more > 0 ? [`+${more}`] : []),
  ].join(" · ");
};

const equalTo = (column: Strings, needle: string) =>
  Uint8Array.from({ length: column.count }, (_, at) =>
    stringAt(column, at) === needle ? 1 : 0
  );

const setsWithin = (index: JobIndex, needle: string) => {
  const places = index.placeSearch();
  const exact = equalTo(places, needle);
  const exactAlias = equalTo(index.alias, needle);
  const named = exact.includes(1) || exactAlias.includes(1);
  const picked = named ? exact : markHits(places.text, places, needle);
  const aliased = named
    ? exactAlias
    : markHits(index.alias.text, index.alias, needle);
  for (let at = 0; at < aliased.length; at += 1) {
    if (aliased[at] === 1) {
      picked[index.aliasPlace[at] ?? 0] = 1;
    }
  }
  for (let at = 0; at < picked.length; at += 1) {
    const parent = index.placeParent[at] ?? 0;
    if (parent > 0 && picked[parent - 1] === 1) {
      picked[at] = 1;
    }
  }
  return Uint8Array.from({ length: index.setStart.length - 1 }, (_, set) =>
    membersOf(index, set).some((place) => picked[place] === 1) ? 1 : 0
  );
};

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
  location: locationOf(index, index.location[at] ?? 0),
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
  const place = searchable(query.location.trim());
  if (place) {
    const hits = setsWithin(index, place);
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
  const folded = query.company ? PAGE_SIZE : GROUP_ROWS;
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
        if (group.rows.length < (shown.get(slug) ?? folded)) {
          group.rows.push(rowAt(index, at, slug, today));
        }
      }
    }
  }

  return { companies: rank.size, groups, jobs };
};
