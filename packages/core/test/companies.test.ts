import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  ALL_COMPANIES,
  decodeDirectory,
  encodeDirectory,
  searchCompanies,
} from "../src/companies.ts";
import type { CompanyQuery, DirectoryCompany } from "../src/companies.ts";
import { CompanySort, CompanyStatus, PAGE_SIZE } from "../src/domain.ts";
import type { CompanyRow } from "../src/domain.ts";
import { byName, tokens } from "../src/text.ts";
import {
  InvestorSlug,
  backedBy,
  between,
  investors,
  oneTo,
  upTo,
} from "./support.ts";

const Company = Schema.Struct({
  backers: upTo(3, InvestorSlug),
  description: Schema.Literals(["", "Spend management", "Issue tracking"]),
  jobs: Schema.Literals([0, 0, 1, 12, 40]),
  logo: Schema.Boolean,
  newestHour: Schema.Literals([0, 0, 7, 9]),
  status: Schema.NullOr(CompanyStatus),
  words: oneTo(
    2,
    Schema.Literals(["Ramp", "Linear", "Data", "Labs", "AI", ".io", "10x", "9"])
  ),
});

const Filters = Schema.Struct({
  hiring: Schema.Literal(true),
  investors: oneTo(2, InvestorSlug),
  page: between(1, 3),
  q: Schema.Literals(["ramp", "LABS ai", "data  linear", "zzz"]),
  sort: CompanySort,
  status: oneTo(2, CompanyStatus),
  withoutInvestors: oneTo(2, InvestorSlug),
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
    (!query.hiring || company.jobs > 0) &&
    (query.status.length === 0 ||
      (company.status !== null && query.status.includes(company.status))) &&
    (known.length === 0 ||
      known.some((slug) => company.investors.includes(slug))) &&
    !query.withoutInvestors.some((slug) => company.investors.includes(slug)) &&
    tokens(query.q).every((token) => company.name.toLowerCase().includes(token))
  );
};

describe("searchCompanies", () => {
  it.prop(
    "answers any query as a plain filter would, most-hiring, newest-hiring or alphabetical first",
    {
      companies: upTo(130, Company),
      filters: Filters,
      used: upTo(3, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ companies, filters, used }) => {
      const query = { ...ALL_COMPANIES, ...Struct.pick(filters, used) };
      const rows = companies.map(listed);
      const directory = decodeDirectory(
        encodeDirectory(investors, rows).buffer
      );
      const byJobs = rows.toSorted(
        (a, b) => b.jobs - a.jobs || byName(a.name, b.name)
      );
      const ordered = {
        jobs: byJobs,
        name: byJobs.toSorted((a, b) => byName(a.name, b.name)),
        newest: byJobs.toSorted((a, b) => b.newestHour - a.newestHour),
      }[query.sort];
      const expected = ordered
        .filter((company) => matches(company, query))
        .map(({ newestHour: _, ...row }) => row);
      const first = (query.page - 1) * PAGE_SIZE;
      expect(searchCompanies(directory, query)).toStrictEqual({
        rows: expected.slice(first, first + PAGE_SIZE),
        total: expected.length,
      });
    },
    { arbitrary: { runs: 300, size: 130 } }
  );
  it("lists a long description up to its last whole word within 200 characters, which is more than a row shows", () => {
    const row = listed(
      {
        backers: [],
        description: "",
        jobs: 0,
        logo: false,
        newestHour: 0,
        status: null,
        words: ["Ramp"],
      },
      0
    );
    const directory = decodeDirectory(
      encodeDirectory(investors, [
        { ...row, description: "Ramps ".repeat(40).trim() },
      ]).buffer
    );
    expect(searchCompanies(directory, ALL_COMPANIES).rows[0]?.description).toBe(
      "Ramps ".repeat(33).trim()
    );
  });
});
