import { describe, expect, it } from "vitest";

import { classifyFunction, classifyLevel } from "../src/classify.ts";
import {
  decodeDirectory,
  encodeDirectory,
  searchCompanies,
} from "../src/companies.ts";
import { jobKey, shardLine, shardRecord } from "../src/ids.ts";
import { decodeJobIndex, encodeJobIndex, searchJobs } from "../src/jobs.ts";
import type { IndexedJob, JobQuery } from "../src/jobs.ts";

const DAY = 86_400_000;

const investors = [
  { name: "Alpha", slug: "alpha", url: "https://alpha.vc" },
  { name: "Beta", slug: "beta", url: "https://beta.vc" },
];

const ramp = {
  domain: "ramp.com",
  investors: ["alpha"],
  name: "Ramp",
  slug: "ramp",
};
const linear = {
  domain: "linear.app",
  investors: ["alpha", "beta"],
  name: "Linear",
  slug: "linear",
};
const companies = [ramp, linear];

const job = (overrides: Partial<IndexedJob>): IndexedJob => ({
  company: 0,
  fn: "engineering",
  id: 1,
  level: "senior",
  location: "New York, NY",
  postedAtMillis: 100 * DAY,
  salary: null,
  title: "Software Engineer",
  workplace: null,
  ...overrides,
});

const index = decodeJobIndex(
  encodeJobIndex({
    companies,
    investors,
    jobs: [
      job({
        id: 1,
        postedAtMillis: 90 * DAY,
        title: "Staff Software Engineer",
      }),
      job({
        company: 1,
        fn: "design",
        id: 2,
        location: "Remote · Europe",
        postedAtMillis: 100 * DAY,
        salary: { currency: "EUR", max: 140_000, min: 110_000 },
        title: "Product Designer",
        workplace: "remote",
      }),
      job({
        id: 3,
        postedAtMillis: 95 * DAY,
        salary: { currency: "USD", max: 240_000, min: 180_000 },
        title: "Senior Data Engineer",
      }),
    ],
    syncedAt: "2026-12-06T00:00:00Z",
  }).buffer
);

const query = (overrides: Partial<JobQuery> = {}): JobQuery => ({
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
  ...overrides,
});

const titles = (overrides?: Partial<JobQuery>) =>
  searchJobs(index, query(overrides), 100).rows.map((row) => row.title);

describe("searchJobs", () => {
  it("returns every job newest first", () => {
    expect(titles()).toEqual([
      "Product Designer",
      "Senior Data Engineer",
      "Staff Software Engineer",
    ]);
  });

  it("matches each token against the title or the company", () => {
    expect(titles({ q: "ramp engineer" })).toEqual([
      "Senior Data Engineer",
      "Staff Software Engineer",
    ]);
    expect(titles({ q: "LINEAR" })).toEqual(["Product Designer"]);
    expect(titles({ q: "engineer designer" })).toEqual([]);
  });

  it("combines the structured filters", () => {
    expect(titles({ workplace: ["remote"] })).toEqual(["Product Designer"]);
    expect(titles({ location: "new york" })).toHaveLength(2);
    expect(titles({ investors: ["beta"] })).toEqual(["Product Designer"]);
    expect(titles({ fn: ["engineering"], days: 7 })).toEqual([
      "Senior Data Engineer",
    ]);
    expect(titles({ minSalary: 1 })).toHaveLength(2);
    expect(titles({ minSalary: 200 })).toEqual(["Senior Data Engineer"]);
    expect(titles({ company: "linear" })).toEqual(["Product Designer"]);
  });

  it("narrows to saved keys and drops hidden ones", () => {
    const saved = jobKey("ramp", 3);
    expect(titles({ only: [saved, "gone-zz"] })).toEqual([
      "Senior Data Engineer",
    ]);
    expect(titles({ hide: [saved] })).toHaveLength(2);
  });

  it("resolves a row for display", () => {
    expect(searchJobs(index, query({ q: "designer" }), 103).rows[0]).toEqual({
      age: 3,
      company: linear,
      fn: "design",
      key: "linear-2",
      level: "senior",
      location: "Remote · Europe",
      salary: "€110–140k",
      title: "Product Designer",
      workplace: "remote",
    });
  });
});

describe("searchCompanies", () => {
  const directory = decodeDirectory(
    encodeDirectory(investors, [
      { ...ramp, description: "Spend management", jobs: 0, status: "acquired" },
      { ...linear, description: "Issue tracking", jobs: 12, status: null },
    ]).buffer
  );

  it("lists the most-hiring companies first and filters them", () => {
    const all = { hiring: false, investors: [], page: 1, q: "" };
    expect(
      searchCompanies(directory, all).rows.map((row) => [row.slug, row.status])
    ).toEqual([
      ["linear", null],
      ["ramp", "acquired"],
    ]);
    expect(searchCompanies(directory, { ...all, hiring: true }).total).toBe(1);
    expect(searchCompanies(directory, { ...all, q: "ram" }).total).toBe(1);
    expect(
      searchCompanies(directory, { ...all, investors: ["beta"] }).total
    ).toBe(1);
  });
});

describe("classifiers", () => {
  it.each([
    ["Senior Software Engineer, Payments", "engineering", "senior"],
    ["Solutions Engineer", "sales", "mid"],
    ["Product Manager, Growth", "product", "mid"],
    ["Senior Product Manager", "product", "senior"],
    ["Engineering Manager", "engineering", "manager"],
    ["VP of Marketing", "marketing", "executive"],
    ["Data Scientist Intern", "data", "intern"],
    ["Research Scientist", "research", "mid"],
    ["Staff Product Designer", "design", "staff"],
    ["Customer Success Manager", "customer", "mid"],
    ["General Counsel", "legal", "mid"],
  ])("%s → %s / %s", (title, fn, level) => {
    expect(classifyFunction(title)).toBe(fn);
    expect(classifyLevel(title)).toBe(level);
  });

  it("falls back to the department", () => {
    expect(classifyFunction("Wizard", "Engineering")).toBe("engineering");
    expect(classifyFunction("Wizard")).toBeNull();
  });
});

describe("shards", () => {
  it("finds one record without parsing its neighbours", () => {
    const shard = [
      shardLine("acme-1", { title: "a\nb" }),
      shardLine("acme-12", { title: "c" }),
    ].join("");
    expect(shardRecord(shard, "acme-12")).toBe('{"title":"c"}');
    expect(shardRecord(shard, "acme-1")).toBe(String.raw`{"title":"a\nb"}`);
    expect(shardRecord(shard, "acme-2")).toBeUndefined();
  });
});
