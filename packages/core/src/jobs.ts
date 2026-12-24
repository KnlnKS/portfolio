import { Schema } from "effect";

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
  STATUSES,
  Sort,
  UNSAID_WORKPLACE,
  WORKPLACES,
  Workplace,
} from "./domain.ts";
import type { CompanyRef, JobGroups, JobRow } from "./domain.ts";
import { hash32, jobKey, parseJobKey } from "./ids.ts";
import { investorMasks, investorSlugs, markBacked, sumBacked } from "./mask.ts";
import { decodePlaces, encodePlaces, locationOf, setsIn } from "./places.ts";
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
import { Choice } from "./tree.ts";

export const JobQuery = Schema.Struct({
  company: Schema.String,
  days: Schema.Int,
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
  withoutInvestors: Schema.Array(Schema.String),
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
  withoutInvestors: [],
  workplace: [],
};

export const Overview = Schema.Struct({
  currencies: Schema.Array(Schema.String),
  investors: Schema.Array(Investor),
  syncedAt: Schema.String,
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
  readonly posting: string;
  readonly postedAtMillis: number | null;
  readonly salary: Salary | null;
  readonly title: string;
  readonly url: string;
  readonly workplace: Workplace;
}

const MAX_COMPANIES = 2 ** 16;
const UNDATED = 0;
const POSTING = "\0";

const encodeUrls = (jobs: readonly IndexedJob[]) => {
  const templates = dictionary();
  return {
    posting: jobs.map(({ posting }) => posting),
    url: Uint32Array.from(jobs, ({ posting, url }) =>
      templates.id(posting === "" ? url : url.replaceAll(posting, POSTING))
    ),
    urlTemplate: templates.values(),
  };
};

export const encodeJobIndex = (input: {
  readonly companies: readonly IndexedCompany[];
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
    (a, b) => (b.postedAtMillis ?? -1) - (a.postedAtMillis ?? -1)
  );
  const currencies = dictionary();
  const places = encodePlaces(jobs);

  const columns = {
    company: Uint16Array.from(jobs, (job) => job.company),
    companyDomain: input.companies.map((company) => company.domain),
    companyInvestors: investorMasks(
      input.investors,
      input.companies.map((company) => company.investors)
    ),
    companyLogo: Uint8Array.from(input.companies, (company) =>
      Number(company.logo)
    ),
    companyName: input.companies.map((company) => foldable(company.name)),
    companySlug: input.companies.map((company) => company.slug),
    companyStatus: Uint8Array.from(input.companies, (company) =>
      code(STATUSES, company.status)
    ),
    currency: Uint8Array.from(jobs, (job) =>
      job.salary ? currencies.id(job.salary.currency) : 0
    ),
    fn: Uint8Array.from(jobs, (job) => code(FUNCTIONS, job.fn)),
    level: Uint8Array.from(jobs, (job) => code(LEVELS, job.level)),
    location: places.location,
    posted: Uint32Array.from(jobs, ({ postedAtMillis }) =>
      postedAtMillis === null ? UNDATED : epochHour(postedAtMillis)
    ),
    salaryMax: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.max ?? 0) / 1000)
    ),
    salaryMin: Uint32Array.from(jobs, (job) =>
      Math.round((job.salary?.min ?? 0) / 1000)
    ),
    title: jobs.map((job) => foldable(job.title)),
    workplace: Uint8Array.from(jobs, (job) => code(WORKPLACES, job.workplace)),
    ...encodeUrls(jobs),
  };

  return encodeTable(
    {
      currencies: currencies.values(),
      investors: input.investors,
      syncedAt: input.syncedAt,
      places: places.menu,
    } satisfies Overview,
    { ...columns, ...places.columns }
  );
};

const inUsd = (
  { currencies }: Overview,
  currency: Uint8Array,
  amounts: Uint32Array,
  otherwise: Uint32Array
) => {
  const rates = currencies.map(usdRate);
  return (at: number) =>
    (amounts[at] || otherwise[at] || 0) * (rates[currency[at] ?? 0] ?? 0);
};

export const decodeJobIndex = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, Overview);
  const title = strings(table, "title");
  const posting = strings(table, "posting");
  const companyName = strings(table, "companyName");
  const companySlug = strings(table, "companySlug");
  const currency = u8(table, "currency");
  const salaryMax = u32(table, "salaryMax");
  const salaryMin = u32(table, "salaryMin");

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
    companyLogo: u8(table, "companyLogo"),
    companySlug,
    companyStatus: u8(table, "companyStatus"),
    count: title.count,
    currency,
    fn: u8(table, "fn"),
    id: lazy(() =>
      Uint32Array.from({ length: posting.count }, (_, at) =>
        hash32(stringAt(posting, at))
      )
    ),
    level: u8(table, "level"),
    location: u32(table, "location"),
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
    posted: u32(table, "posted"),
    posting,
    salaryMax,
    salaryMin,
    title,
    titleLower: lazy(() => title.text.toLowerCase()),
    url: u32(table, "url"),
    urlTemplate: strings(table, "urlTemplate"),
    workplace: u8(table, "workplace"),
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

const rowAt = (index: JobIndex, at: number, companySlug: string): JobRow => ({
  fn: uncode(FUNCTIONS, index.fn[at]),
  key: jobKey(companySlug, hash32(stringAt(index.posting, at))),
  level: uncode(LEVELS, index.level[at]),
  location: locationOf(index.places, index.location[at] ?? 0),
  posted: index.posted[at] || null,
  salary: formatSalary(
    index.salaryMin[at] ?? 0,
    index.salaryMax[at] ?? 0,
    index.meta.currencies[index.currency[at] ?? 0] ?? ""
  ),
  title: stringAt(index.title, at),
  url: stringAt(index.urlTemplate, index.url[at] ?? 0).replaceAll(
    POSTING,
    stringAt(index.posting, at)
  ),
  workplace: uncode(WORKPLACES, index.workplace[at]) ?? UNSAID_WORKPLACE,
});

type Check = (at: number, owner: number) => boolean;

interface Facet {
  readonly codes: ArrayLike<number>;
  readonly counts: Uint32Array;
  readonly passing: Uint8Array | undefined;
}

const wantedIn = <A>(values: readonly A[], selected: readonly A[]) =>
  selected.length === 0
    ? undefined
    : Uint8Array.from([
        0,
        ...values.map((value) => Number(selected.includes(value))),
      ]);

const facetsOf = (index: JobIndex, query: JobQuery) => {
  const ofJob = <A>(
    codes: Uint8Array,
    values: readonly A[],
    selected: readonly A[]
  ): Facet => ({
    codes,
    counts: new Uint32Array(values.length + 1),
    passing: wantedIn(values, selected),
  });
  const ofCompany = (passing: Uint8Array | undefined): Facet => ({
    codes: index.company,
    counts: new Uint32Array(index.companySlug.count),
    passing,
  });
  const status = wantedIn(STATUSES, query.status);
  return {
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
    status: ofCompany(
      status && index.companyStatus.map((kind) => status[kind] ?? 0)
    ),
    workplace: ofJob(index.workplace, WORKPLACES, query.workplace),
  };
};

const tally = ({ codes, counts }: Facet, at: number) => {
  const slot = codes[at] ?? 0;
  counts[slot] = (counts[slot] ?? 0) + 1;
};

const counted = (counts: Uint32Array) => [...counts.subarray(1)];

const countedFrom = (counts: Uint32Array) => {
  const sums = [...counts];
  for (let at = sums.length - 2; at >= 0; at -= 1) {
    sums[at] = (sums[at] ?? 0) + (sums[at + 1] ?? 0);
  }
  return sums;
};

const countedBy = (codes: Uint8Array, amounts: Uint32Array, kinds: number) => {
  const sums = new Uint32Array(kinds + 1);
  for (const [row, amount] of amounts.entries()) {
    const slot = codes[row] ?? 0;
    sums[slot] = (sums[slot] ?? 0) + amount;
  }
  return counted(sums);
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

interface Word {
  readonly names: Uint8Array;
  readonly needle: string;
  readonly titles: Uint8Array;
}

const wordsIn = (index: JobIndex, query: JobQuery): Word[] =>
  tokens(query.q).map((needle) => ({
    names: markHits(index.companyNameLower(), index.companyName, needle),
    needle,
    titles: markHits(index.titleLower(), index.title, needle),
  }));

const checksFor = (
  index: JobIndex,
  query: JobQuery,
  words: readonly Word[]
): Check[] => {
  const checks: Check[] = words.map(
    ({ names, titles }) =>
      (at, owner) =>
        titles[at] === 1 || names[owner] === 1
  );

  if (query.company) {
    const company = index.companyIndex().get(query.company);
    checks.push((_, owner) => owner === company);
  }
  const shunned = markBacked(
    index.meta.investors,
    index.companyInvestors,
    query.withoutInvestors
  );
  if (shunned) {
    checks.push((_, owner) => shunned[owner] !== 1);
  }
  if (query.places.length > 0) {
    const hits = setsIn(index.places, index.meta.places, query.places);
    checks.push((at) => hits[index.location[at] ?? 0] === 1);
  }
  if (query.only) {
    const only = packKeys(index, query.only);
    const ids = index.id();
    checks.push((at, owner) => only.has(pack(owner, ids[at] ?? 0)));
  }
  if (query.hide.length > 0) {
    const hide = packKeys(index, query.hide);
    const ids = index.id();
    checks.push((at, owner) => !hide.has(pack(owner, ids[at] ?? 0)));
  }
  return checks;
};

type Score = (at: number) => number;

const RANK = 2 ** 20;

const scoreFor = (
  index: JobIndex,
  query: JobQuery,
  words: readonly Word[]
): Score | undefined => {
  if (query.sort === "salary") {
    const { currency, meta, salaryMax, salaryMin } = index;
    const least = inUsd(meta, currency, salaryMin, salaryMax);
    return (at) => Math.round(least(at));
  }
  const [only] = words;
  if (query.sort === "newest" || !only) {
    return undefined;
  }
  const { offsets } = index.title;
  const phrase =
    words.length === 1
      ? only.titles
      : markHits(
          index.titleLower(),
          index.title,
          words.map(({ needle }) => needle).join(" ")
        );
  return (at) => {
    if (words.some(({ titles }) => titles[at] !== 1)) {
      return RANK;
    }
    const length = (offsets[at + 1] ?? 0) - (offsets[at] ?? 0);
    return (phrase[at] === 1 ? 3 : 2) * RANK - Math.min(RANK - 1, length);
  };
};

const matched = (
  index: JobIndex,
  oldest: number | null,
  checks: readonly Check[],
  facets: ReturnType<typeof facetsOf>
) => {
  const ofJobs = [facets.fn, facets.level, facets.pay, facets.workplace];
  const ofCompanies = [facets.investors, facets.status];
  const narrowing = [...ofJobs, ...ofCompanies].filter(
    ({ passing }) => passing !== undefined
  );
  const hiring: number[] = [];
  const hits = new Uint32Array(index.count);
  const totals = new Uint32Array(index.companySlug.count);
  let found = 0;

  for (let at = 0; at < index.count; at += 1) {
    if (oldest !== null && (index.posted[at] || -Infinity) < oldest) {
      break;
    }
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
  return { hiring, hits: hits.subarray(0, found), totals };
};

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
  return {
    companies: (one: number, other: number) =>
      (highest[other] ?? 0) - (highest[one] ?? 0) ||
      (best[one] ?? 0) - (best[other] ?? 0),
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
  const facets = facetsOf(index, query);
  const { hiring, hits, totals } = matched(
    index,
    query.days > 0 ? hour - query.days * HOURS_PER_DAY : null,
    checksFor(index, query, words),
    facets
  );
  const score = scoreFor(index, query, words);
  const order = score && ranked(index, hits, score);
  const first = Math.max(0, query.page - 1) * GROUPS_PER_PAGE;
  const page = (order ? hiring.toSorted(order.companies) : hiring).slice(
    first,
    first + GROUPS_PER_PAGE
  );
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
      fn: counted(facets.fn.counts),
      investors: sumBacked(
        index.meta.investors,
        index.companyInvestors,
        facets.investors.counts
      ),
      level: counted(facets.level.counts),
      pay: countedFrom(facets.pay.counts),
      status: countedBy(
        index.companyStatus,
        facets.status.counts,
        STATUSES.length
      ),
      workplace: counted(facets.workplace.counts),
    },
    groups: page.map((owner, place) => {
      const company = companyAt(index, owner);
      const { slug } = company;
      const own = rows[place] ?? [];
      return {
        company,
        rows: (order ? own.toSorted(order.rows) : own)
          .slice(
            0,
            shown.get(slug) ?? (slug === query.company ? PAGE_SIZE : GROUP_ROWS)
          )
          .map((at) => rowAt(index, at, slug)),
        total: totals[owner] ?? 0,
      };
    }),
    jobs: hits.length,
  };
};
