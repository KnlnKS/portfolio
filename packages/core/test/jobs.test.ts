import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  GROUPS_PER_PAGE,
  GROUP_ROWS,
  JobFunction,
  Level,
  Workplace,
  epochDay,
} from "../src/domain.ts";
import type { JobRow } from "../src/domain.ts";
import { jobKey } from "../src/ids.ts";
import type { JobQuery } from "../src/jobs.ts";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  searchJobs,
} from "../src/jobs.ts";
import type { Place, Spelling } from "../src/places.ts";
import { formatSalary, usdRate } from "../src/salary.ts";
import { tokens } from "../src/text.ts";
import { InvestorSlug, between, investors, oneTo, upTo } from "./support.ts";

const DAY = 86_400_000;

const ramp = {
  domain: "ramp.com",
  investors: ["alpha"],
  name: "Ramp",
  slug: "ramp",
};
const companies = [
  ramp,
  {
    domain: "linear.app",
    investors: ["alpha", "gamma"],
    name: "Linear",
    slug: "linear",
  },
  {
    domain: "acme.co",
    investors: ["beta"],
    name: "Acme Data Co",
    slug: "acme-co",
  },
  {
    domain: "constructor.io",
    investors: ["beta"],
    name: "Constructor",
    slug: "constructor",
  },
  ...Array.from({ length: 2 * GROUPS_PER_PAGE }, (_, at) => ({
    domain: `small${at}.example`,
    investors: at % 2 === 0 ? ["gamma"] : [],
    name: `Small ${at}`,
    slug: `small-${at}`,
  })),
];
const BUSY = 4;
const SMALL = companies.length - BUSY;

const IDS = [0, 1, 2, 3, 30];
const PLACES: readonly Place[] = [
  ["North America", "United States", "New York", "New York, NY"],
  ["North America", "United States", "New York", "York, NY"],
  ["North America", "United States", "Pennsylvania", "York, PA"],
  ["North America", "United States"],
  ["Europe", "UK", "London, UK"],
  ["Europe", "UK"],
  ["Asia", "Japan", "Tokyo, Japan"],
  ["Europe", "Switzerland", "Zürich, Switzerland"],
  ["North America", "Canada", "Zurich, Canada"],
  ["North America", "United States", "Missouri", "St. Louis, MO"],
];
const SPELLINGS: readonly Spelling[] = [
  {
    name: "NYC",
    place: ["North America", "United States", "New York", "New York, NY"],
  },
  { name: "USA", place: ["North America", "United States"] },
  { name: "America", place: ["North America", "United States"] },
  {
    name: "York",
    place: ["North America", "United States", "Pennsylvania", "York, PA"],
  },
  { name: "Big Smoke", place: ["Europe", "UK", "London, UK"] },
  { name: "BIG SMOKE", place: ["Asia", "Japan", "Tokyo, Japan"] },
  { name: "PA", place: ["North America", "United States", "Pennsylvania"] },
  { name: "Zurich", place: ["Europe", "Switzerland", "Zürich, Switzerland"] },
  { name: "Nihon", place: ["Asia", "Japan"] },
  { name: "Zürich", place: ["Europe", "Switzerland", "Zurich, Switzerland"] },
  {
    name: "S.T.L.",
    place: ["North America", "United States", "Missouri", "St. Louis, MO"],
  },
];
const PAY = [0, 100_000, 180_000, 250_000, 400_000];

const Job = Schema.Struct({
  company: between(0, 2 * SMALL - 1),
  fn: Schema.NullOr(JobFunction),
  id: Schema.Literals(IDS),
  level: Schema.NullOr(Level),
  places: upTo(5, between(0, PLACES.length - 1)),
  postedAtMillis: between(0, 120 * DAY),
  spellings: upTo(2, between(0, SPELLINGS.length - 1)),
  salary: Schema.NullOr(
    Schema.Struct({
      currency: Schema.Literals(["USD", "EUR", "JPY"]),
      max: Schema.Literals(PAY),
      min: Schema.Literals(PAY),
    })
  ),
  words: upTo(
    3,
    Schema.Literals(["Staff", "Data", "Engineer", "Designer", "Ramp"])
  ),
  workplace: Schema.NullOr(Workplace),
});

const Key = Schema.Literals([
  ...companies.flatMap(({ slug }) => IDS.map((id) => jobKey(slug, id))),
  "gone-zz",
]);

const Filters = Schema.Struct({
  company: Schema.Literals(["ramp", "linear", "acme-co", "nobody"]),
  days: between(1, 130),
  fn: oneTo(2, JobFunction),
  hide: oneTo(4, Key),
  investors: oneTo(2, InvestorSlug),
  level: oneTo(2, Level),
  location: Schema.Literals([
    "york",
    " York, NY ",
    "New York",
    "united states",
    "UK",
    "tokyo, japan",
    "europe",
    "zurich",
    "nyc",
    "america",
    "usa",
    "smoke",
    "big smoke",
    "nihon",
    "pa",
    "zürich",
    "st louis",
    "St. Louis, MO",
    "s.t.l",
  ]),
  minSalary: Schema.Literals([1, 100, 250]),
  only: upTo(6, Key),
  page: between(1, 3),
  q: Schema.Literals(["engineer", "LINEAR", "acme data", "staff  ramp"]),
  shown: Schema.Record(
    Schema.Literals(["ramp", "constructor", "small-1"]),
    between(0, 12)
  ),
  workplace: oneTo(2, Workplace),
});

const titled = ({ company, words, ...job }: typeof Job.Type) => ({
  ...job,
  company: company < SMALL ? company % BUSY : company - SMALL + BUSY,
  places: job.places.map((at) => PLACES[at] ?? []),
  spellings: job.spellings.flatMap((at) => SPELLINGS[at] ?? []),
  title: words.join(" "),
});
type Listed = ReturnType<typeof titled>;

const companyOf = ({ company }: Listed) => companies[company] ?? ramp;

const thousands = (amount = 0) => Math.round(amount / 1000);

const among = <A>(selected: readonly A[], value: A | null) =>
  selected.length === 0 || selected.some((one) => one === value);

const pays = ({ salary }: Listed, least: number) => {
  const pay = thousands(salary?.max);
  if (least === 0) {
    return true;
  }
  return least === 1
    ? pay !== 0
    : pay * usdRate(salary?.currency ?? "") >= least;
};

interface Named {
  readonly labels: readonly string[];
  readonly aliases: readonly Spelling[];
}

const plain = (text: string) =>
  text
    .normalize("NFD")
    .toLowerCase()
    .split(/[^\p{L}\p{N}\p{M}.'’]+/u)
    .map((word) => word.replaceAll(/[\p{M}.'’]/gu, ""))
    .filter(Boolean)
    .join(" ");

const located = (job: Listed, query: JobQuery, { aliases, labels }: Named) => {
  const needle = plain(query.location);
  const exact =
    labels.includes(needle) || aliases.some(({ name }) => name === needle);
  const hit = (name: string) =>
    exact ? name === needle : name.includes(needle);
  return (
    needle === "" ||
    job.places.some((path) =>
      path.some(
        (label, depth) =>
          hit(plain(label)) ||
          aliases.some(
            ({ name, place }) =>
              hit(name) &&
              place.join("\n") === path.slice(0, depth + 1).join("\n")
          )
      )
    )
  );
};

const namesOf = (listed: readonly Listed[]): Named => {
  const spelled = listed
    .flatMap((job) => job.spellings)
    .map(({ name, place }) => ({ name: plain(name), place }));
  const votes = ({ name, place }: Spelling) =>
    spelled.filter(
      (other) =>
        other.name === name && other.place.join("\n") === place.join("\n")
    ).length;
  const aliases = [...new Set(spelled.map(({ name }) => name))].flatMap(
    (name) =>
      spelled
        .filter((other) => other.name === name)
        .toSorted((a, b) => votes(b) - votes(a))
        .slice(0, 1)
  );
  const paths = [
    ...listed.flatMap((job) => job.places),
    ...spelled.map(({ place }) => place),
  ].flatMap((path) => path.map((_, depth) => path.slice(0, depth + 1)));
  const hides = (name: string, place: Place) =>
    paths.some(
      (path) =>
        place.some((label, depth) => path[depth] !== label) &&
        ` ${plain(path.at(-1) ?? "")} `.includes(` ${plain(name)} `)
    );
  return {
    aliases: aliases.filter(
      ({ name, place }) =>
        !plain(place.at(-1) ?? "").includes(name) && !hides(name, place)
    ),
    labels: paths.map((path) => plain(path.at(-1) ?? "")),
  };
};

const matches = (job: Listed, query: JobQuery, today: number, names: Named) => {
  const company = companyOf(job);
  const key = jobKey(company.slug, job.id);
  const known = query.investors.filter((slug) =>
    investors.some((investor) => investor.slug === slug)
  );
  const words = [job.title, company.name].map((text) => text.toLowerCase());
  return [
    query.days === 0 || epochDay(job.postedAtMillis) >= today - query.days,
    among(query.workplace, job.workplace),
    among(query.fn, job.fn),
    among(query.level, job.level),
    query.company === "" || query.company === company.slug,
    known.length === 0 ||
      known.some((slug) => company.investors.includes(slug)),
    pays(job, query.minSalary),
    located(job, query, names),
    query.only === null || query.only.includes(key),
    !query.hide.includes(key),
    tokens(query.q).every((token) =>
      words.some((text) => text.includes(token))
    ),
  ].every(Boolean);
};

const locationOf = ({ places }: Listed) =>
  [
    ...places.slice(0, 3).map((path) => path.at(-1)),
    ...(places.length > 3 ? [`+${places.length - 3}`] : []),
  ].join(" · ");

const rowOf = (job: Listed, today: number): JobRow => ({
  age: Math.max(0, today - epochDay(job.postedAtMillis)),
  fn: job.fn,
  key: jobKey(companyOf(job).slug, job.id),
  level: job.level,
  location: locationOf(job),
  salary: formatSalary(
    thousands(job.salary?.min),
    thousands(job.salary?.max),
    job.salary?.currency ?? ""
  ),
  title: job.title,
  workplace: job.workplace,
});

const groupedBy = (
  expected: readonly Listed[],
  query: JobQuery,
  today: number
) => {
  const hiring = [...new Set(expected.map(companyOf))];
  const first = (query.page - 1) * GROUPS_PER_PAGE;
  return {
    companies: hiring.length,
    groups: hiring.slice(first, first + GROUPS_PER_PAGE).map((company) => {
      const own = expected.filter((job) => companyOf(job) === company);
      const shown = Object.hasOwn(query.shown, company.slug)
        ? query.shown[company.slug]
        : GROUP_ROWS;
      return {
        company,
        rows: own.slice(0, shown).map((job) => rowOf(job, today)),
        total: own.length,
      };
    }),
    jobs: expected.length,
  };
};

const placedJob = (places: readonly Place[]) => ({
  company: 0,
  fn: null,
  id: 0,
  level: null,
  places,
  postedAtMillis: 0,
  salary: null,
  spellings: [],
  title: "",
  workplace: null,
});

const expectSearched = (
  jobs: readonly (typeof Job.Type)[],
  query: JobQuery,
  today: number
) => {
  const index = decodeJobIndex(
    encodeJobIndex({
      companies,
      investors,
      jobs: jobs.map(titled),
      syncedAt: "",
    }).buffer
  );
  const listed = jobs
    .map(titled)
    .toSorted((a, b) => b.postedAtMillis - a.postedAtMillis);
  const names = namesOf(listed);
  const expected = listed.filter((job) => matches(job, query, today, names));
  expect(searchJobs(index, query, today)).toStrictEqual(
    groupedBy(expected, query, today)
  );
};

describe("searchJobs", () => {
  it.prop(
    "answers any query as a plain filter over the jobs would, grouped by company with the newest job first",
    {
      filters: Filters,
      jobs: upTo(130, Job),
      today: between(0, 140),
      used: oneTo(3, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ filters, jobs, today, used }) => {
      expectSearched(
        jobs,
        { ...ALL_JOBS, ...Struct.pick(filters, used) },
        today
      );
    },
    { arbitrary: { runs: 300, size: 130 } }
  );

  it.prop(
    "finds a place by its label or by the spelling that most often named it, with every job inside it",
    { jobs: upTo(40, Job), location: Filters.fields.location },
    ({ jobs, location }) => {
      expectSearched(jobs, { ...ALL_JOBS, location }, 0);
    },
    { arbitrary: { runs: 300, size: 40 } }
  );

  it("suggests the places with the most jobs inside them, counting each job once", () => {
    const sf = ["North America", "United States", "San Francisco, CA"];
    const ny = ["North America", "United States", "New York, NY"];
    const london = ["Europe", "UK", "London, UK"];
    const index = decodeJobIndex(
      encodeJobIndex({
        companies,
        investors,
        jobs: [placedJob([sf, ny]), placedJob([london]), placedJob([london])],
        syncedAt: "",
      }).buffer
    );
    expect(index.meta.topPlaces).toStrictEqual([
      "Europe",
      "UK",
      "London, UK",
      "North America",
      "United States",
      "San Francisco, CA",
      "New York, NY",
    ]);
  });

  it("refuses more hiring companies than the company column can number", () => {
    expect(() =>
      encodeJobIndex({
        companies: Array.from({ length: 2 ** 16 + 1 }, () => ramp),
        investors,
        jobs: [],
        syncedAt: "",
      })
    ).toThrow(RangeError);
  });
});
