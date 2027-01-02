import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  CompanyStatus,
  FUNCTIONS,
  GROUPS_PER_PAGE,
  GROUP_ROWS,
  JobFunction,
  LEVELS,
  Level,
  PAGE_SIZE,
  PAY_FLOORS,
  POSTED_DAYS,
  STATUSES,
  WORKPLACES,
  Workplace,
  HOURS_PER_DAY,
  epochHour,
} from "../src/domain.ts";
import type { JobRow } from "../src/domain.ts";
import type { IndexedCompany, IndexedJob, JobQuery } from "../src/jobs.ts";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  keyOfJob,
  searchJobs,
} from "../src/jobs.ts";
import type { Place } from "../src/places.ts";
import { formatSalary, Salary, usdRate } from "../src/salary.ts";
import {
  InvestorSlug,
  backedBy,
  between,
  investors,
  oneTo,
  startsAWord,
  upTo,
  wordsOf,
  tallied,
  withoutEach,
} from "./support.ts";

const DAY = 86_400_000;

const ramp: IndexedCompany = {
  domain: "ramp.com",
  investors: ["alpha"],
  logo: true,
  name: "Ramp",
  slug: "ramp",
  status: "public",
};
const companies: readonly IndexedCompany[] = [
  ramp,
  {
    domain: "linear.app",
    investors: ["alpha", "gamma"],
    logo: false,
    name: "Linear",
    slug: "linear",
    status: "private",
  },
  {
    domain: "acme.co",
    investors: ["beta"],
    logo: true,
    name: "Acme Data Co",
    slug: "acme-co",
    status: "acquired",
  },
  {
    domain: "constructor.io",
    investors: ["beta"],
    logo: false,
    name: "Constructor",
    slug: "constructor",
    status: "private",
  },
  ...Array.from({ length: 2 * GROUPS_PER_PAGE }, (_, at) => ({
    domain: `small${at}.example`,
    investors: at % 2 === 0 ? ["gamma"] : [],
    logo: at % 3 === 0,
    name: `Small ${at}`,
    slug: `small-${at}`,
    status: STATUSES[at % 3] ?? STATUSES[0],
  })),
];
const BUSY = 4;
const SMALL = companies.length - BUSY;

const PLACES: readonly Place[] = [
  ["Americas", "United States", "New York", "New York, NY"],
  ["Americas", "United States", "Georgia", "Atlanta, GA"],
  ["Americas", "United States", "Georgia"],
  ["Americas", "United States"],
  ["Europe", "Georgia", "", "Tbilisi, Georgia"],
  ["Europe", "United Kingdom", "England, UK", "London, UK"],
  ["Asia-Pacific", "Japan", "", "Tokyo, Japan"],
  ["Europe"],
  ["", "Antarctica"],
];
const PAY = [0, 100_000, 180_000, 199_999, 200_000, 250_000, 400_000];
const POSTED = Array.from({ length: 40 }, (_, at) => (at + 1) * DAY + at);

const Job = Schema.Struct({
  company: between(0, 2 * SMALL - 1),
  fn: Schema.NullOr(JobFunction),
  level: Schema.NullOr(Level),
  places: upTo(5, between(0, PLACES.length - 1)),
  postedAtMillis: Schema.NullOr(Schema.Literals(POSTED)),
  salary: Schema.NullOr(
    Schema.Struct({
      currency: Schema.Literals(["USD", "EUR", "JPY"]),
      kind: Salary.fields.kind,
      max: Schema.Literals(PAY),
      min: Schema.Literals(PAY),
    })
  ),
  variant: Schema.Literals([0, 1, 2, 4_000_000_000]),
  words: upTo(
    3,
    Schema.Literals(["Staff", "Data", "Engineer", "Designer", "Ramp"])
  ),
  workplace: Workplace,
});

const Filters = Schema.Struct({
  company: Schema.Literals(["ramp", "linear", "acme-co", "nobody"]),
  days: Schema.Literals(POSTED_DAYS),
  fn: oneTo(2, JobFunction),
  held: oneTo(4, between(0, 129)),
  hidden: oneTo(40, between(0, 129)),
  investors: oneTo(2, InvestorSlug),
  level: oneTo(2, Level),
  minSalary: Schema.Literals(PAY_FLOORS),
  only: Schema.Literals(["saved", "hidden"]),
  saved: upTo(40, between(0, 129)),
  page: between(1, 3),
  places: oneTo(
    2,
    Schema.Literals([
      "americas",
      "united-states",
      "new-york-ny",
      "georgia",
      "tbilisi-georgia",
      "europe",
      "london-uk",
      "japan",
      "tokyo-japan",
      "antarctica",
      "new-york",
      "england-uk",
      "united-states.more",
      "georgia.more",
      "japan.more",
      "nowhere",
    ])
  ),
  q: Schema.Literals(["eng", "LINEAR", "acme data", "staff  ramp"]),
  shown: Schema.Record(
    Schema.Literals(["ramp", "constructor", "small-1"]),
    between(0, 12)
  ),
  sort: Schema.Literals(["relevance", "salary"]),
  status: oneTo(2, CompanyStatus),
  workplace: oneTo(2, Workplace),
});

const companyOf = ({ company }: IndexedJob) => companies[company] ?? ramp;

const titled = ({ company, words, ...job }: typeof Job.Type) => {
  const row = {
    ...job,
    company: company < SMALL ? company % BUSY : company - SMALL + BUSY,
    places: job.places.map((at) => PLACES[at] ?? []),
    title: words.join(" "),
  };
  return { ...row, key: keyOfJob(companyOf(row).slug, row) };
};
type Listed = ReturnType<typeof titled>;

const rampKey = (title: string, places: readonly Place[]) =>
  keyOfJob(ramp.slug, { places, title });

const among = <A>(selected: readonly A[], value: A | null) =>
  selected.length === 0 || selected.some((one) => one === value);

const floorOf = ({ salary }: Listed) =>
  salary && (salary.kind === "yearly" || salary.kind === "hourly")
    ? Math.floor(salary.min * usdRate(salary.currency))
    : 0;

const reaches = (job: Listed, floor: number) => floorOf(job) >= floor * 1000;

const NAMED_DEPTHS = [0, 1, 3];

const slugOf = (label = "") => label.toLowerCase().replaceAll(/[^a-z]+/gu, "-");

const located =
  (picked: readonly string[], menu: readonly string[]) => (path: Place) => {
    const more = `${slugOf(path[1])}.more`;
    return (
      NAMED_DEPTHS.some((depth) => picked.includes(slugOf(path[depth]))) ||
      (path[3] !== undefined &&
        picked.includes(more) &&
        menu.includes(more) &&
        !menu.includes(slugOf(path[3])))
    );
  };

const postedWithin = (
  { postedAtMillis }: Listed,
  days: number,
  today: number
) =>
  days === 0 ||
  (postedAtMillis !== null &&
    epochHour(postedAtMillis) >= today - days * HOURS_PER_DAY);

const matches = (query: JobQuery, today: number, menu: readonly string[]) => {
  const known = backedBy(query.investors);
  const words = wordsOf(query.q);
  const matchesPlace = located(query.places, menu);
  return (job: Listed) => {
    const company = companyOf(job);
    return (
      postedWithin(job, query.days, today) &&
      among(query.workplace, job.workplace) &&
      among(query.fn, job.fn) &&
      among(query.level, job.level) &&
      (!query.company || query.company === company.slug) &&
      (known.length === 0 ||
        known.some((slug) => company.investors.includes(slug))) &&
      among(query.status, company.status) &&
      reaches(job, query.minSalary) &&
      (query.places.length === 0 || job.places.some(matchesPlace)) &&
      (query.held.includes(job.key) ||
        (query.only
          ? query[query.only].includes(job.key)
          : !query.hidden.includes(job.key))) &&
      words.every(
        (word) =>
          startsAWord(job.title, word) || startsAWord(company.name, word)
      )
    );
  };
};

const locationOf = (places: readonly Place[]) =>
  [
    ...places.slice(0, 3).map((path) => path.at(-1)),
    ...(places.length > 3 ? [`+${places.length - 3}`] : []),
  ].join(" · ");

const rowOf =
  (matchesPlace: (path: Place) => boolean) =>
  (job: Listed): JobRow => ({
    key: job.key,
    location: locationOf([
      ...job.places.filter(matchesPlace),
      ...job.places.filter((place) => !matchesPlace(place)),
    ]),
    posted: job.postedAtMillis === null ? null : epochHour(job.postedAtMillis),
    salary: formatSalary(job.salary),
    title: job.title,
    requisition: null,
    url: null,
    workplace: job.workplace,
  });

const closeness = (job: Listed, query: JobQuery) => {
  const words = wordsOf(query.q);
  const own = wordsOf(job.title);
  if (!words.every((word) => startsAWord(job.title, word))) {
    return [1, 0];
  }
  const together = own.some((_, at) =>
    own.slice(at).join(" ").startsWith(words.join(" "))
  );
  const whole = words.every((word) => own.includes(word));
  return [2 + 2 * Number(together) + Number(whole), -job.title.length];
};

const scoreOf = (job: Listed, query: JobQuery) => {
  if (query.sort === "salary") {
    return [floorOf(job), 0];
  }
  return query.sort === "newest" || query.q === ""
    ? [0, 0]
    : closeness(job, query);
};

const bestFirst = (expected: readonly Listed[], query: JobQuery) =>
  expected.toSorted((one, other) => {
    const [rank = 0, near = 0] = scoreOf(one, query);
    const [otherRank = 0, otherNear = 0] = scoreOf(other, query);
    return otherRank - rank || otherNear - near;
  });

const groupedBy = (
  listed: readonly Listed[],
  query: JobQuery,
  today: number,
  menu: readonly string[]
) => {
  const matching = (asked: JobQuery) =>
    listed.filter(matches(asked, today, menu));
  const expected = bestFirst(matching(query), query);
  const row = rowOf(located(query.places, menu));
  const hiring = [...new Set(expected.map(companyOf))];
  const first = (query.page - 1) * GROUPS_PER_PAGE;
  return {
    companies: hiring.length,
    counts: {
      only: {
        saved: matching({ ...query, held: [], only: "saved" }).length,
        hidden: matching({ ...query, held: [], only: "hidden" }).length,
      },
      days: tallied(
        ["", ...POSTED_DAYS],
        matching({ ...query, days: 0 }),
        (job, days) => postedWithin(job, Number(days), today)
      ),
      fn: tallied(
        FUNCTIONS,
        matching({ ...query, fn: [] }),
        (job, fn) => job.fn === fn
      ),
      investors: tallied(
        investors.map(({ slug }) => slug),
        matching({ ...query, investors: [] }),
        (job, slug) => companyOf(job).investors.includes(slug)
      ),
      level: tallied(
        LEVELS,
        matching({ ...query, level: [] }),
        (job, level) => job.level === level
      ),
      pay: tallied(
        ["", ...PAY_FLOORS],
        matching({ ...query, minSalary: 0 }),
        (job, floor) => reaches(job, Number(floor))
      ),
      places: tallied(menu, matching({ ...query, places: [] }), (job, slug) =>
        job.places.some(located([slug], menu))
      ),
      status: tallied(
        STATUSES,
        matching({ ...query, status: [] }),
        (job, status) => companyOf(job).status === status
      ),
      workplace: tallied(
        WORKPLACES,
        matching({ ...query, workplace: [] }),
        (job, workplace) => job.workplace === workplace
      ),
    },
    groups: hiring.slice(first, first + GROUPS_PER_PAGE).map((company) => {
      const own = expected.filter((job) => companyOf(job) === company);
      const titles = [...new Set(own.map(({ title }) => title))];
      const opened = company.slug === query.company ? PAGE_SIZE : GROUP_ROWS;
      const shown = Object.hasOwn(query.shown, company.slug)
        ? query.shown[company.slug]
        : opened;
      return {
        company: Struct.omit(company, ["status"]),
        rows: titles
          .slice(0, shown)
          .map((title) => own.filter((job) => job.title === title).map(row)),
        total: titles.length,
      };
    }),
    jobs: expected.length,
    without: withoutEach(matching, query, ALL_JOBS, [
      "company",
      "days",
      "fn",
      "investors",
      "level",
      "minSalary",
      "only",
      "places",
      "q",
      "status",
      "workplace",
    ]),
  };
};

const placedJob = (places: readonly Place[]): IndexedJob => ({
  company: 0,
  fn: null,
  level: null,
  places,
  postedAtMillis: 0,
  salary: null,
  title: "",
  workplace: "onsite",
});

const expectSearched = (
  jobs: readonly Listed[],
  query: JobQuery,
  today: number
) => {
  const index = decodeJobIndex(
    encodeJobIndex({ companies, investors, jobs }).buffer
  );
  const listed = jobs.toSorted(
    (a, b) =>
      (b.postedAtMillis ?? -1) - (a.postedAtMillis ?? -1) ||
      a.company - b.company
  );
  const menu = index.meta.places.map(({ slug }) => slug);
  expect(searchJobs(index, query, today)).toStrictEqual(
    groupedBy(listed, query, today, menu)
  );
};

describe("searchJobs", () => {
  it("reuses only the current text matches across sorts and filters", () => {
    const jobs = [
      { ...placedJob([]), title: "Product Designer" },
      { ...placedJob([]), title: "Engineer" },
    ];
    const index = decodeJobIndex(
      encodeJobIndex({ companies, investors, jobs }).buffer
    );
    const query = { ...ALL_JOBS, q: "product designer" };
    const cached = index.matches(query.q);
    const phrase = cached.phrase();
    expect(searchJobs(index, { ...query, sort: "relevance" }, 0).jobs).toBe(1);
    expect(searchJobs(index, { ...query, workplace: ["remote"] }, 0).jobs).toBe(
      0
    );
    expect(index.matches(query.q).words).toBe(cached.words);
    expect(index.matches(query.q).phrase()).toBe(phrase);
    expect(searchJobs(index, ALL_JOBS, 0).jobs).toBe(2);
    expect(index.matches(query.q).words).not.toBe(cached.words);
  });

  it.prop(
    "answers any query as a plain filter over the jobs would, grouped by company in the order asked for, counting what each menu choice would leave",
    {
      filters: Filters,
      jobs: upTo(130, Job),
      today: between(0, 45 * HOURS_PER_DAY),
      used: oneTo(5, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ filters, jobs, today, used }) => {
      const listed = jobs.map(titled);
      const keysAt = (rows: readonly number[]) =>
        rows.map((at) => listed[at]?.key ?? "gone-zz");
      const asked = {
        ...filters,
        held: keysAt(filters.held),
        hidden: keysAt(filters.hidden),
        saved: keysAt(filters.saved),
      };
      expectSearched(
        listed,
        { ...ALL_JOBS, ...Struct.pick(asked, used) },
        today
      );
    },
    { arbitrary: { runs: 300, size: 130 }, timeout: 10_000 }
  );

  it("lists regions, then their countries with 25 jobs, then those countries' cities with 250 and the rest as more cities, busiest first, each choice counting once every job it leaves", () => {
    const sf: Place = [
      "Americas",
      "United States",
      "California",
      "San Francisco, CA",
    ];
    const ny: Place = ["Americas", "United States", "New York", "New York, NY"];
    const london: Place = [
      "Europe",
      "United Kingdom",
      "England, UK",
      "London, UK",
    ];
    const jobs = [
      ...Array.from({ length: 150 }, () => placedJob([sf, ny])),
      ...Array.from({ length: 100 }, () => placedJob([sf])),
      ...Array.from({ length: 30 }, () =>
        placedJob([["Americas", "United States"]])
      ),
      ...Array.from({ length: 250 }, () => placedJob([london])),
      ...Array.from({ length: 24 }, () => placedJob([["Europe", "Germany"]])),
      ...Array.from({ length: 25 }, () =>
        placedJob([["Asia-Pacific", "Japan", "", "Tokyo, Japan"]])
      ),
      ...Array.from({ length: 200 }, () => placedJob([["", "Antarctica"]])),
    ];
    const index = decodeJobIndex(
      encodeJobIndex({ companies, investors, jobs }).buffer
    );
    expect(index.meta.places).toStrictEqual([
      { name: "Americas", parent: -1, slug: "americas" },
      { name: "United States", parent: 0, slug: "united-states" },
      { name: "San Francisco", parent: 1, slug: "san-francisco-ca" },
      { name: "More cities", parent: 1, slug: "united-states.more" },
      { name: "Europe", parent: -1, slug: "europe" },
      { name: "United Kingdom", parent: 4, slug: "united-kingdom" },
      { name: "London", parent: 5, slug: "london-uk" },
      { name: "Asia-Pacific", parent: -1, slug: "asia-pacific" },
      { name: "Japan", parent: 7, slug: "japan" },
    ]);
    const counted = {
      americas: 280,
      "united-states": 280,
      "san-francisco-ca": 250,
      "united-states.more": 150,
      europe: 274,
      "united-kingdom": 250,
      "london-uk": 250,
      "asia-pacific": 25,
      japan: 25,
    };
    expect(searchJobs(index, ALL_JOBS, 0).counts.places).toStrictEqual(counted);
    expect(
      Object.fromEntries(
        Struct.keys(counted).map((slug) => [
          slug,
          searchJobs(index, { ...ALL_JOBS, places: [slug] }, 0).jobs,
        ])
      )
    ).toStrictEqual(counted);
  });

  it("knows a job by its title and places, in whatever order its board lists them", () => {
    const both = PLACES.slice(0, 2);
    expect(rampKey("Engineer", both)).toBe(
      rampKey("Engineer", both.toReversed())
    );
    expect(
      new Set([
        rampKey("Engineer", both),
        rampKey("Engineer", both.slice(1)),
        rampKey("Designer", both),
      ]).size
    ).toBe(3);
  });

  it("puts a title that holds the words side by side above one that scatters them, whole words above longer ones, a shorter title above a longer, and a match on the company's name last", () => {
    const closest = [
      "Staff Ramp",
      "Staff Ramp Engineer",
      "Staff Ramps",
      "Ramp Staff",
      "Ramps Staff",
      "Staff",
    ];
    const index = decodeJobIndex(
      encodeJobIndex({
        companies,
        investors,
        jobs: closest.map((title, id) => ({
          ...placedJob([]),
          postedAtMillis: id * DAY,
          title,
        })),
      }).buffer
    );
    const [found] = searchJobs(
      index,
      {
        ...ALL_JOBS,
        q: "staff ramp",
        shown: { ramp: closest.length },
        sort: "relevance",
      },
      0
    ).groups;
    expect(found?.rows.map(([{ title }]) => title)).toStrictEqual(closest);
  });
});
