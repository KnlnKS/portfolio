import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  JobFunction,
  Level,
  PAGE_SIZE,
  Workplace,
  epochDay,
} from "../src/domain.ts";
import type { JobRow } from "../src/domain.ts";
import { jobKey } from "../src/ids.ts";
import type { JobQuery, Place } from "../src/jobs.ts";
import {
  ALL_JOBS,
  decodeJobIndex,
  encodeJobIndex,
  searchJobs,
} from "../src/jobs.ts";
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
];

const IDS = [0, 1, 2, 3, 30];
const PLACES: readonly Place[] = [
  ["North America", "United States", "New York", "New York, NY"],
  ["North America", "United States", "New York", "York, NY"],
  ["North America", "United States", "Pennsylvania", "York, PA"],
  ["North America", "United States"],
  ["Europe", "UK", "London, UK"],
  ["Europe", "UK"],
  ["Asia", "Japan", "Tokyo, Japan"],
];
const PAY = [0, 100_000, 180_000, 250_000, 400_000];

const Job = Schema.Struct({
  company: between(0, companies.length - 1),
  fn: Schema.NullOr(JobFunction),
  id: Schema.Literals(IDS),
  level: Schema.NullOr(Level),
  places: upTo(5, between(0, PLACES.length - 1)),
  postedAtMillis: between(0, 120 * DAY),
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
  ]),
  minSalary: Schema.Literals([1, 100, 250]),
  only: upTo(6, Key),
  page: between(1, 3),
  q: Schema.Literals(["engineer", "LINEAR", "acme data", "staff  ramp"]),
  workplace: oneTo(2, Workplace),
});

const titled = ({ words, ...job }: typeof Job.Type) => ({
  ...job,
  places: job.places.map((at) => PLACES[at] ?? []),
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

const located = (job: Listed, query: JobQuery, labels: readonly string[]) => {
  const needle = query.location.trim().toLowerCase();
  const exact = labels.includes(needle);
  return (
    needle === "" ||
    job.places.some((path) =>
      path.some((label) =>
        exact
          ? label.toLowerCase() === needle
          : label.toLowerCase().includes(needle)
      )
    )
  );
};

const matches = (
  job: Listed,
  query: JobQuery,
  today: number,
  labels: readonly string[]
) => {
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
    located(job, query, labels),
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

const rowOf = (job: Listed, today: number): JobRow => {
  const company = companyOf(job);
  return {
    age: Math.max(0, today - epochDay(job.postedAtMillis)),
    company,
    fn: job.fn,
    key: jobKey(company.slug, job.id),
    level: job.level,
    location: locationOf(job),
    salary: formatSalary(
      thousands(job.salary?.min),
      thousands(job.salary?.max),
      job.salary?.currency ?? ""
    ),
    title: job.title,
    workplace: job.workplace,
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
  title: "",
  workplace: null,
});

describe("searchJobs", () => {
  it.prop(
    "answers any query as a plain filter over the jobs would, newest first",
    {
      filters: Filters,
      jobs: upTo(130, Job),
      today: between(0, 140),
      used: oneTo(3, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ filters, jobs, today, used }) => {
      const query = { ...ALL_JOBS, ...Struct.pick(filters, used) };
      const listed = jobs.map(titled);
      const index = decodeJobIndex(
        encodeJobIndex({ companies, investors, jobs: listed, syncedAt: "" })
          .buffer
      );
      const labels = listed.flatMap((job) =>
        job.places.flat().map((label) => label.toLowerCase())
      );
      const expected = listed
        .toSorted((a, b) => b.postedAtMillis - a.postedAtMillis)
        .filter((job) => matches(job, query, today, labels));
      const first = (query.page - 1) * PAGE_SIZE;
      expect(searchJobs(index, query, today)).toStrictEqual({
        rows: expected
          .slice(first, first + PAGE_SIZE)
          .map((job) => rowOf(job, today)),
        total: expected.length,
      });
    },
    { arbitrary: { runs: 300, size: 130 } }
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
