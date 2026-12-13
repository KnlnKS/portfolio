import { describe, expect, it } from "@effect/vitest";
import { Schema, Struct } from "effect";

import { CompanyStatus, INVESTOR_SORTS } from "../src/domain.ts";
import { ALL_INVESTORS, backers, searchInvestors } from "../src/investors.ts";
import { tokens } from "../src/text.ts";
import { InvestorSlug, backedBy, investors, oneTo, upTo } from "./support.ts";

const NAMES = ["beta Fund", "Alpha", "Gamma alpha"];

const firms = investors.map((investor, at) => ({
  ...investor,
  name: NAMES[at] ?? "",
}));

const Company = Schema.Struct({
  backers: upTo(3, InvestorSlug),
  jobs: Schema.Literals([0, 0, 1, 12, 40]),
  status: Schema.NullOr(CompanyStatus),
});

const Filters = Schema.Struct({
  q: Schema.Literals(["ALPHA", "a  fun", "m", "zzz"]),
  sort: Schema.Literals(INVESTOR_SORTS),
  status: oneTo(2, CompanyStatus),
});

describe("searchInvestors", () => {
  it.prop(
    "counts each investor's companies and jobs in the statuses asked for, drops the ones left with none, and lists them A to Z or most companies first",
    {
      companies: upTo(12, Company),
      filters: Filters,
      used: upTo(3, Schema.Literals(Struct.keys(Filters.fields))),
    },
    ({ companies, filters, used }) => {
      const query = { ...ALL_INVESTORS, ...Struct.pick(filters, used) };
      const rows = companies.map(({ backers: picked, ...company }) => ({
        ...company,
        investors: backedBy(picked),
      }));
      const counted = firms
        .map((firm) => {
          const backed = rows.filter(
            (row) =>
              row.investors.includes(firm.slug) &&
              (query.status.length === 0 ||
                (row.status !== null && query.status.includes(row.status)))
          );
          return {
            ...firm,
            companies: backed.length,
            jobs: backed.reduce((sum, { jobs }) => sum + jobs, 0),
          };
        })
        .filter(
          (firm) =>
            (query.status.length === 0 || firm.companies > 0) &&
            tokens(query.q).every((token) =>
              firm.name.toLowerCase().includes(token)
            )
        )
        .toSorted((a, b) =>
          a.name.localeCompare(b.name, "en", { sensitivity: "base" })
        );
      expect(searchInvestors(backers(firms, rows), query)).toStrictEqual(
        query.sort === "name"
          ? counted
          : counted.toSorted((a, b) => b.companies - a.companies)
      );
    },
    { arbitrary: { runs: 300, size: 12 } }
  );
});
