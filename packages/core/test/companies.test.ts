import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  ALL_COMPANIES,
  decodeDirectory,
  encodeDirectory,
  searchCompanies,
} from "../src/companies.ts";
import type { CompanyQuery, DirectoryCompany } from "../src/companies.ts";
import {
  CompanySort,
  CompanyStatus,
  PAGE_SIZE,
  STATUSES,
} from "../src/domain.ts";
import type { CompanyRow } from "../src/domain.ts";
import { byName } from "../src/text.ts";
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

const Company = Schema.Struct({
  backers: upTo(3, InvestorSlug),
  description: Schema.Literals([
    "",
    "Spend management",
    "Data tracking",
    "Ramp analytics",
  ]),
  jobs: Schema.Literals([1, 1, 3, 12, 40]),
  logo: Schema.Boolean,
  newestHour: Schema.Literals([0, 0, 7, 9]),
  status: CompanyStatus,
  words: oneTo(
    2,
    Schema.Literals(["Ramp", "Linear", "Data", "Labs", "AI", ".io", "10x", "9"])
  ),
});

const Filters = Schema.Struct({
  investors: oneTo(2, InvestorSlug),
  page: between(1, 3),
  status: oneTo(2, CompanyStatus),
});

const listed = (
  { backers, words, ...company }: typeof Company.Type,
  at: number
): DirectoryCompany => ({
  ...company,
  domain: `${at}.example`,
  investors: backedBy(backers),
  name: words.join(" "),
  slug: `company-${at}`,
});

const matches = (company: CompanyRow, query: CompanyQuery) => {
  const known = backedBy(query.investors);
  return (
    (query.status.length === 0 || query.status.includes(company.status)) &&
    (known.length === 0 ||
      known.some((slug) => company.investors.includes(slug))) &&
    wordsOf(query.q).every(
      (word) =>
        startsAWord(company.name, word) ||
        startsAWord(company.description, word)
    )
  );
};

describe("searchCompanies", () => {
  it("reuses only the current text matches across status changes", () => {
    const row = listed(
      {
        backers: [],
        description: "Spend management",
        jobs: 1,
        logo: false,
        newestHour: 0,
        status: "private",
        words: ["Ramp"],
      },
      0
    );
    const directory = decodeDirectory(encodeDirectory(investors, [row]).buffer);
    const query = { ...ALL_COMPANIES, q: "ramp spend" };
    const words = directory.words(query.q);
    expect(searchCompanies(directory, query).rows).toHaveLength(1);
    expect(
      searchCompanies(directory, { ...query, status: ["public"] }).rows
    ).toHaveLength(0);
    expect(directory.words(query.q)).toBe(words);
    expect(
      searchCompanies(directory, { ...query, q: "analytics" }).rows
    ).toHaveLength(0);
    expect(directory.words(query.q)).not.toBe(words);
  });

  it.prop(
    "matches words across names and descriptions, ranking names first unless sorted explicitly and counting each filter",
    {
      companies: upTo(130, Company),
      filters: Filters,
      q: Schema.Literals([
        "",
        "ramp",
        "LABS ai",
        "data  linear",
        "spend",
        "zzz",
      ]),
      sort: CompanySort,
      used: upTo(3, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ companies, filters, q, sort, used }) => {
      const query = {
        ...ALL_COMPANIES,
        q,
        sort,
        ...Struct.pick(filters, used),
      };
      const rows = companies.map(listed);
      const directory = decodeDirectory(
        encodeDirectory(investors, rows).buffer
      );
      const byJobs = rows.toSorted(
        (a, b) => b.jobs - a.jobs || byName(a.name, b.name)
      );
      const inName = (company: CompanyRow) =>
        wordsOf(query.q).every((word) => startsAWord(company.name, word));
      const ordered = {
        relevance: byJobs.toSorted(
          (a, b) => Number(inName(b)) - Number(inName(a))
        ),
        jobs: byJobs,
        name: byJobs.toSorted((a, b) => byName(a.name, b.name)),
        newest: byJobs.toSorted((a, b) => b.newestHour - a.newestHour),
      }[query.sort];
      const matching = (asked: CompanyQuery) =>
        ordered.filter((company) => matches(company, asked));
      const expected = matching(query).map(({ newestHour: _, ...row }) => row);
      const first = (query.page - 1) * PAGE_SIZE;
      expect(searchCompanies(directory, query)).toStrictEqual({
        counts: {
          investors: tallied(
            investors.map(({ slug }) => slug),
            matching({ ...query, investors: [] }),
            (company, slug) => company.investors.includes(slug)
          ),
          status: tallied(
            STATUSES,
            matching({ ...query, status: [] }),
            (company, status) => company.status === status
          ),
        },
        rows: expected.slice(first, first + PAGE_SIZE),
        total: expected.length,
        without: withoutEach(matching, query, ALL_COMPANIES, [
          "investors",
          "q",
          "status",
        ]),
      });
    },
    { arbitrary: { runs: 300, size: 130 } }
  );
  it("finds a word beyond the 200-character excerpt shown in the list", () => {
    const row = listed(
      {
        backers: [],
        description: "",
        jobs: 1,
        logo: false,
        newestHour: 0,
        status: "private",
        words: ["Ramp"],
      },
      0
    );
    const directory = decodeDirectory(
      encodeDirectory(investors, [
        { ...row, description: `${"Ramps ".repeat(40)}Aerospace` },
      ]).buffer
    );
    expect(
      searchCompanies(directory, { ...ALL_COMPANIES, q: "aerospace" }).rows[0]
        ?.description
    ).toBe("Ramps ".repeat(33).trim());
  });
});
