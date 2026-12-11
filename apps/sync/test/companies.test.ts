import { describe, expect, it } from "vitest";

import { mergeCompanies, withSlugs } from "../src/companies.ts";
import { investor } from "../src/vc/connector.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";

const portfolio = (slug: string, companies: PortfolioCompany[]) => ({
  companies,
  investor: { domain: "", name: slug, slug, url: "" },
});

const NO_ALIASES = new Map<string, string>();

const described = (description: string) =>
  mergeCompanies(
    [portfolio("a", [{ description, name: "Ramp", website: "ramp.com" }])],
    NO_ALIASES
  )[0]?.description;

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

  it("ends a long description at its last whole sentence, or at a word when it has none to end at", () => {
    const sentence = `${"Ramp saves companies time and money ".repeat(3).trim()}.`;
    const rambling = "Ramp is the finance platform for ".repeat(9);
    expect(described(sentence)).toBe(sentence);
    expect(described(`${sentence} ${sentence} ${sentence}`)).toBe(
      `${sentence} ${sentence}`
    );
    expect(described(rambling)).toBe(
      `${rambling.slice(0, 220).replace(/\s+\S*$/u, "")}…`
    );
    expect(described(`Hi. ${rambling}`)).toBe(
      `${`Hi. ${rambling}`.slice(0, 220).replace(/\s+\S*$/u, "")}…`
    );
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
