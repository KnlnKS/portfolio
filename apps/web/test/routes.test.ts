import { describe, expect, it } from "@effect/vitest";

import { AppRoute, backedBy } from "../src/routes.ts";

describe("backedBy", () => {
  it("adds an investor to the search it is clicked in, once, from the first page", () => {
    const search = { inv: "a16z", page: 3, q: "ai" };
    const both = AppRoute.Jobs.href({
      search: { inv: "a16z,sequoia", q: "ai" },
    });
    expect(backedBy(AppRoute.Jobs({ search }), "sequoia")).toBe(both);
    expect(
      backedBy(
        AppRoute.Jobs({ search: { ...search, inv: "a16z,sequoia" } }),
        "sequoia"
      )
    ).toBe(both);
  });
});
