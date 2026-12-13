import { describe, expect, it } from "@effect/vitest";
import { ALL_COMPANIES } from "@portfolio/core/companies";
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
          inv: "sequoia,,-a16z,gv",
          level: "",
          loc: "new-york-ny,,london-uk",
          page: 3,
          pay: "150000.9",
          q: "staff",
          only: "saved",
          sort: "salary",
          status: "public,thriving",
          wp: "remote",
        },
        { hidden: ["ramp-1"], saved: ["ramp-2"] }
      )
    ).toStrictEqual({
      company: "ramp",
      days: 0,
      fn: ["engineering", "design"],
      hide: ["ramp-1"],
      investors: ["sequoia", "gv"],
      level: [],
      minSalary: 150_000,
      only: ["ramp-2"],
      page: 3,
      places: ["new-york-ny", "london-uk"],
      q: "staff",
      shown: {},
      sort: "salary",
      status: ["public"],
      withoutInvestors: ["a16z"],
      workplace: ["remote"],
    });
  });

  it("lists only the hidden jobs, none hidden from it, when asked for them", () => {
    expect(
      toJobQuery(
        { only: "hidden", page: 1 },
        { hidden: ["ramp-1"], saved: ["ramp-2"] }
      )
    ).toMatchObject({ hide: [], only: ["ramp-1"] });
  });

  it("puts the closest titles first only while there are words to be close to", () => {
    expect(toJobQuery({ page: 1, q: "staff" }, NO_PREFS).sort).toBe(
      "relevance"
    );
    expect(
      toJobQuery({ page: 1, q: "staff", sort: "newest" }, NO_PREFS).sort
    ).toBe("newest");
    expect(toJobQuery({ page: 1, sort: "relevance" }, NO_PREFS).sort).toBe(
      "newest"
    );
  });
});

describe("toCompanyQuery", () => {
  it("reads an address without filters as every company", () => {
    expect(toCompanyQuery({ page: 1 })).toStrictEqual(ALL_COMPANIES);
  });

  it("reads the hiring switch, the investors in and out, statuses and order picked", () => {
    expect(
      toCompanyQuery({
        hiring: "1",
        inv: "a16z,-sequoia",
        page: 2,
        q: "ai",
        sort: "newest",
        status: "acquired,thriving,public",
      })
    ).toStrictEqual({
      hiring: true,
      investors: ["a16z"],
      page: 2,
      q: "ai",
      sort: "newest",
      status: ["public", "acquired"],
      withoutInvestors: ["sequoia"],
    });
  });
});
