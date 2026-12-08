import { describe, expect, it } from "vitest";

import { mergeCompanies } from "../src/companies.ts";
import { investor } from "../src/vc/connector.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";

const portfolio = (slug: string, companies: PortfolioCompany[]) => ({
  companies,
  investor: { domain: "", name: slug, slug, url: "" },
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

  it("lists no investor as a portfolio company", () => {
    const merged = mergeCompanies([
      {
        companies: [
          { name: "Menlo Ventures", website: "https://www.menlovc.com" },
          { name: "8VC", website: "8vc.com" },
          { name: "Anthropic", website: "anthropic.com" },
        ],
        investor: investor("Menlo", "https://menlovc.com"),
      },
      {
        companies: [],
        investor: investor("8VC", "https://www.8vc.com"),
      },
    ]);
    expect(merged.map(({ domain }) => domain)).toStrictEqual(["anthropic.com"]);
  });
});
