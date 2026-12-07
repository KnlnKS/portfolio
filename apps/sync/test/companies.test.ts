import { describe, expect, it } from "vitest";

import { mergeCompanies } from "../src/companies.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";

const portfolio = (slug: string, companies: PortfolioCompany[]) => ({
  companies,
  investor: { name: slug, slug, url: "" },
});

describe("mergeCompanies", () => {
  it("keeps one company per site, with every investor and the furthest status", () => {
    const merged = mergeCompanies([
      portfolio("a", [
        {
          name: "Roblox",
          status: "active",
          website: "https://corp.roblox.com/",
        },
        {
          name: "Siri",
          status: "acquired",
          website: "https://www.apple.com/siri",
        },
        { name: "Apollo", website: "apollo.io" },
      ]),
      portfolio("b", [
        { name: "Roblox", status: "public", website: "roblox.com" },
        { name: "Apple", status: "public", website: "apple.com" },
        { name: "Apollo", website: "apollographql.com" },
      ]),
    ]);
    expect(
      merged.map(({ domain, investors, status }) => [
        domain,
        investors.join("+"),
        status,
      ])
    ).toStrictEqual([
      ["apollo.io", "a", null],
      ["apollographql.com", "b", null],
      ["apple.com", "b", "public"],
      ["roblox.com", "b+a", "public"],
    ]);
  });
});
