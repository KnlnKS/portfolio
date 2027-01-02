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
          days: "5",
          fn: "design,retail,astrology,clinical,engineering,trades",
          inv: "sequoia,,gv",
          level: "",
          loc: "new-york-ny,,london-uk",
          page: 3,
          pay: "150",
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
      held: [],
      hidden: ["ramp-1"],
      investors: ["sequoia", "gv"],
      level: [],
      minSalary: 150,
      only: "saved",
      saved: ["ramp-2"],
      page: 3,
      places: ["new-york-ny", "london-uk"],
      q: "staff",
      shown: {},
      sort: "salary",
      status: ["public"],
      workplace: ["remote"],
    });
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

  it("ranks name matches first until the visitor chooses a sort order", () => {
    const search = { page: 1, q: "aerospace" };
    expect(toCompanyQuery(search).sort).toBe("relevance");
    expect(toCompanyQuery({ ...search, sort: "jobs" }).sort).toBe("jobs");
    expect(toCompanyQuery({ page: 1, sort: "relevance" }).sort).toBe("jobs");
  });

  it("reads the investors, statuses and order picked", () => {
    expect(
      toCompanyQuery({
        inv: "a16z",
        page: 2,
        q: "ai",
        sort: "newest",
        status: "acquired,thriving,public",
      })
    ).toStrictEqual({
      investors: ["a16z"],
      page: 2,
      q: "ai",
      sort: "newest",
      status: ["public", "acquired"],
    });
  });
});
