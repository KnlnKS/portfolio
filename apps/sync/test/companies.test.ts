import { describe, expect, it } from "vitest";

import { mergeCompanies, withSlugs } from "../src/companies.ts";
import { investor } from "../src/vc/connector.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";

const portfolio = (slug: string, companies: PortfolioCompany[]) => ({
  companies,
  investor: { domain: "", name: slug, slug, url: "" },
});

const NO_ALIASES = new Map<string, string>();

describe("mergeCompanies", () => {
  it("keeps one company per site, with every investor and the furthest status", () => {
    const merged = mergeCompanies(
      [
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
      ],
      NO_ALIASES
    );
    expect(
      merged
        .toSorted((a, b) => a.domain.localeCompare(b.domain))
        .map(({ domain, investors, status }) => [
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
    const merged = mergeCompanies(
      [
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
      ],
      NO_ALIASES
    );
    expect(merged.map(({ domain }) => domain)).toStrictEqual(["anthropic.com"]);
  });

  it("folds a domain into the one it is an alias of", () => {
    const merged = mergeCompanies(
      [
        portfolio("a", [{ name: "Reddit", website: "redditinc.com" }]),
        portfolio("b", [{ name: "Reddit", website: "reddit.com" }]),
      ],
      new Map([["redditinc.com", "reddit.com"]])
    );
    expect(
      merged.map(({ domain, investors }) => [domain, investors.join("+")])
    ).toStrictEqual([["reddit.com", "a+b"]]);
  });
});

describe("withSlugs", () => {
  it("names a company by its domain when another took its name first", () => {
    expect(
      withSlugs([
        { domain: "alta.com", name: "Alta" },
        { domain: "alta.io", name: "Alta" },
      ]).map(({ slug }) => slug)
    ).toStrictEqual(["alta", "alta-io"]);
  });
});
