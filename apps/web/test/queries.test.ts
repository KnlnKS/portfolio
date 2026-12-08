import { describe, expect, it } from "@effect/vitest";
import { ALL_COMPANIES } from "@portfolio/core/companies";
import { PAGE_SIZE } from "@portfolio/core/domain";
import { ALL_JOBS } from "@portfolio/core/jobs";

import { toCompanyQuery } from "../src/features/companies/query.ts";
import { toJobQuery } from "../src/features/jobs/query.ts";
import { NO_PREFS } from "../src/prefs.ts";

describe("toJobQuery", () => {
  it("reads an address without filters as every job", () => {
    expect(toJobQuery({ page: 1 }, NO_PREFS)).toStrictEqual(ALL_JOBS);
  });

  it("keeps the filter values it knows, in one order", () => {
    expect(
      toJobQuery(
        {
          company: "ramp",
          days: "soon",
          fn: "design,astrology,engineering",
          inv: "sequoia,,a16z",
          level: "",
          loc: "new-york-ny,,london-uk",
          page: 3,
          pay: "150000.9",
          q: "staff",
          saved: "1",
          wp: "remote",
        },
        { hidden: ["ramp-1"], saved: ["ramp-2"] }
      )
    ).toStrictEqual({
      company: "ramp",
      days: 0,
      fn: ["engineering", "design"],
      hide: ["ramp-1"],
      investors: ["sequoia", "a16z"],
      level: [],
      minSalary: 150_000,
      only: ["ramp-2"],
      page: 3,
      places: ["new-york-ny", "london-uk"],
      q: "staff",
      shown: { ramp: PAGE_SIZE },
      workplace: ["remote"],
    });
  });

  it("lets the reader ask for more of the one company a search is for", () => {
    const asked = { linear: 9, ramp: 2 * PAGE_SIZE };
    expect(
      toJobQuery({ company: "ramp", page: 1 }, NO_PREFS, asked).shown
    ).toStrictEqual(asked);
  });
});

describe("toCompanyQuery", () => {
  it("reads an address without filters as every company", () => {
    expect(toCompanyQuery({ page: 1 })).toStrictEqual(ALL_COMPANIES);
  });

  it("reads the hiring switch and the investors picked", () => {
    expect(
      toCompanyQuery({ hiring: "1", inv: "a16z", page: 2, q: "ai" })
    ).toStrictEqual({ hiring: true, investors: ["a16z"], page: 2, q: "ai" });
  });
});
