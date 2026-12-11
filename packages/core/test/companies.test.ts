import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import {
  ALL_COMPANIES,
  byName,
  decodeDirectory,
  encodeDirectory,
  searchCompanies,
} from "../src/companies.ts";
import type { CompanyQuery } from "../src/companies.ts";
import { COMPANY_SORTS, CompanyStatus, PAGE_SIZE } from "../src/domain.ts";
import type { CompanyRow } from "../src/domain.ts";
import { tokens } from "../src/text.ts";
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
  sort: Schema.Literals(COMPANY_SORTS),
  statuses: oneTo(2, CompanyStatus),
});

const listed = (
  { backers, words, ...company }: typeof Company.Type,
  at: number
): CompanyRow => ({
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
    (query.statuses.length === 0 ||
      (company.status !== null && query.statuses.includes(company.status))) &&
    (known.length === 0 ||
      known.some((slug) => company.investors.includes(slug))) &&
    tokens(query.q).every((token) => company.name.toLowerCase().includes(token))
  );
};

describe("searchCompanies", () => {
  it.prop(
    "answers any query as a plain filter would, most-hiring or alphabetical first",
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
        (a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name)
      );
      const expected = (
        query.sort === "name"
          ? byJobs.toSorted((a, b) => byName(a.name, b.name))
          : byJobs
      ).filter((company) => matches(company, query));
      const first = (query.page - 1) * PAGE_SIZE;
      expect(searchCompanies(directory, query)).toStrictEqual({
        rows: expected.slice(first, first + PAGE_SIZE),
        total: expected.length,
      });
    },
    { arbitrary: { runs: 300, size: 130 } }
  );
});
