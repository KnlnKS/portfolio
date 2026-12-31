import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import {
  DESCRIBED_BEST_BY,
  hasMovedTo,
  mergeCompanies,
  namedAsOnHomepage,
  withSlugs,
} from "../src/companies.ts";
import { investor } from "../src/vc/connector.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";

const portfolio = (slug: string, companies: PortfolioCompany[]) => ({
  companies,
  investor: { domain: "", name: slug, slug },
});

const NO_ALIASES = new Map<string, string>();

const WHOLE = "Ramp is the finance automation platform that saves time.";
const DESCRIPTIONS = [
  "",
  "Finance simplified",
  WHOLE,
  `${WHOLE} `.repeat(4).trim(),
  "Ramp is the finance automation platform designed to save…",
];
const FIRMS = ["menlo-ventures", "a16z", "y-combinator", "unranked-vc"];

const Listing = Schema.Struct({
  copy: Schema.optional(Schema.Literals(["getro", "consider"])),
  description: Schema.Literals(DESCRIPTIONS),
  firm: Schema.Literals(FIRMS),
});

const ranked = (writer: string) => {
  const rank = DESCRIBED_BEST_BY.indexOf(writer);
  return rank === -1 ? DESCRIBED_BEST_BY.indexOf("getro") - 0.5 : rank;
};

const unfit = (text: string) => {
  if (text === "") {
    return 2;
  }
  return text.length >= 40 && text.length <= 160 && !text.endsWith("…") ? 0 : 1;
};

const nameListed = (name: string) =>
  mergeCompanies(
    [portfolio("a", [{ name, website: "acme.com" }])],
    NO_ALIASES
  )[0]?.name;

describe("mergeCompanies", () => {
  it("keeps one company per site, with every investor and the furthest status", () => {
    const merged = mergeCompanies(
      [
        portfolio("a", [
          {
            name: "Roblox",
            status: "private",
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

  it.prop(
    "describes a company in the best-ranked words of 40 to 160 characters, or the best-ranked words at all",
    { listings: Schema.Array(Listing) },
    ({ listings }) => {
      const [about] = mergeCompanies(
        listings.map(({ copy, description, firm }) =>
          portfolio(firm, [
            {
              ...(copy && { copy }),
              description,
              name: "Ramp",
              website: "ramp.com",
            },
          ])
        ),
        NO_ALIASES
      ).map((company) => company.about);
      const [best] = listings
        .map(({ copy, description, firm }) => ({
          by: firm,
          key: [unfit(description), ranked(copy ?? firm)],
          text: description,
        }))
        .toSorted(
          ({ key: [a = 0, b = 0] }, { key: [c = 0, d = 0] }) => a - c || b - d
        );
      expect(about && { by: about.by, text: about.text }).toStrictEqual(
        best && { by: best.by, text: best.text }
      );
    },
    { arbitrary: { runs: 300 } }
  );

  it("takes the legal form off a listed name, but no word a company is known by", () => {
    expect(
      ["Acme, Inc.", "Acme LLC", "Axross Pte Ltd", "Acme Inc (acquired)"].map(
        nameListed
      )
    ).toStrictEqual(["Acme", "Acme", "Axross", "Acme"]);
    for (const name of ["The Bot Company", "Brain Co.", "Incode", "Inc"]) {
      expect(nameListed(name)).toBe(name);
    }
  });

  it("keeps investors listed under an acquired company’s other domain", () => {
    const merged = mergeCompanies(
      [
        portfolio("first", [{ name: "Acme", website: "acme.com" }]),
        portfolio("second", [
          { name: "Nova", website: "nova.ai", status: "acquired" },
          { name: "Unrelated", website: "nova.ai", status: "acquired" },
        ]),
      ],
      new Map([["nova.ai", "acme.com"]])
    );
    expect(merged).toMatchObject([
      {
        domain: "acme.com",
        investors: ["first", "second"],
        names: ["Acme", "Nova"],
        status: "acquired",
      },
    ]);
  });

  it("reads a bracket after a listed name as a note: a former name is one more name, an exit word the status, a buyer nothing", () => {
    const merged = mergeCompanies(
      [
        portfolio("a", [
          {
            name: "Tecton (Databricks)",
            status: "acquired",
            website: "databricks.com",
          },
          {
            name: "Turbonomic  (IBM)",
            status: "acquired",
            website: "turbonomic.com",
          },
          {
            name: "Fin(formerly Intercom)",
            status: "acquired",
            website: "intercom.com",
          },
          { name: "Tilt (f.k.a. Delphia)", website: "delphia.com" },
          {
            name: "InfoScout (acquired by Numerator in 2017)",
            website: "infoscout.co",
          },
          {
            name: "Posh (NASDAQ: POSH)",
            status: "acquired",
            website: "poshmark.com",
          },
        ]),
      ],
      NO_ALIASES
    );
    expect(
      merged
        .toSorted((a, b) => a.domain.localeCompare(b.domain))
        .map(({ domain, names, status }) => [domain, names.join("/"), status])
    ).toStrictEqual([
      ["delphia.com", "Tilt/Delphia", null],
      ["infoscout.co", "InfoScout", "acquired"],
      ["intercom.com", "Fin/Intercom", "acquired"],
      ["poshmark.com", "Posh", "acquired"],
      ["turbonomic.com", "Turbonomic", "acquired"],
    ]);
  });

  it("lists a company its investor has left only when the link is to its own site", () => {
    const merged = mergeCompanies(
      [
        portfolio("a", [
          { exited: true, name: "Elastica", website: "symantec.com" },
          {
            exited: true,
            name: "Airvana",
            status: "public",
            website: "commscope.com",
          },
          { exited: true, name: "SAIC", website: "saic.com" },
          { exited: false, name: "Luma AI", website: "lumalabs.ai" },
          { name: "Lightforce", website: "lf.co" },
        ]),
      ],
      NO_ALIASES
    );
    expect(merged.map(({ domain }) => domain).toSorted()).toStrictEqual([
      "lf.co",
      "lumalabs.ai",
      "saic.com",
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

  it("lists no company whose website is a page on a shared host", () => {
    const merged = mergeCompanies(
      [
        portfolio("neo", [
          { name: "Lab", website: "https://docs.google.com/document/d/1" },
          { name: "Deck", website: "https://drive.google.com/file/d/2" },
          { name: "Site", website: "https://sites.google.com/view/site" },
          { name: "Form", website: "https://forms.gle/3" },
          { name: "Google", website: "https://google.com" },
        ]),
      ],
      NO_ALIASES
    );
    expect(merged.map(({ domain }) => domain)).toStrictEqual(["google.com"]);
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

const named = (names: string[], title: string) => {
  const [company] = mergeCompanies(
    names.map((name, at) =>
      portfolio(`firm-${at}`, [{ name, website: "acme.com" }])
    ),
    NO_ALIASES
  );
  return company && namedAsOnHomepage(company, title).name;
};

describe("namedAsOnHomepage", () => {
  it.each([
    [
      ["Pure Storage", "Everpure"],
      "Unified Data Platform | Everpure (formerly Pure Storage)",
      "Everpure",
    ],
    [
      ["Thycotic", "Delinea"],
      "Delinea | Privileged Identity Security | Thycotic",
      "Delinea",
    ],
    [
      ["Spruce Systems", "SpruceID"],
      "Digital Trust Infrastructure for Government | SpruceID",
      "SpruceID",
    ],
    [
      ["Kubeshop", "Testkube"],
      "Testkube: The Testing Platform for Cloud-Native Teams",
      "Testkube",
    ],
    [
      ["Cobot", "Collaborative Robotics"],
      "Collaborative Robotics - Robots that react to you.",
      "Collaborative Robotics",
    ],
    [
      ["Friends Electric", "Ada"],
      "Customer service in Canada",
      "Friends Electric",
    ],
    [
      ["Tahoe Therapeutics", "Vevo Therapeutics"],
      "Tahoe | Biology",
      "Tahoe Therapeutics",
    ],
  ])("names %j as the homepage %j does", (names, title, expected) => {
    expect(named(names, title)).toBe(expected);
  });
});

describe("hasMovedTo", () => {
  it.each([
    ["Everpure", "purestorage.com", "everpuredata.com", true],
    ["Physicl/nfinite", "nfinite.app", "nfinite.ai", true],
    ["Angi", "angieslist.com", "angi.com", true],
    ["Above Security", "abovesec.com", "above.security", true],
    ["North One", "northone.com", "relayfi.com", false],
    ["Rappi", "rappi.com", "rappi.com.mx", false],
    ["Firebase", "firebase.com", "firebase.google.com", false],
    ["Recall", "recall.network", "recallnet.github.io", false],
  ])("%s at %s has moved to %s: %s", (names, domain, landsOn, moved) => {
    const [company] = mergeCompanies(
      names
        .split("/")
        .map((name, at) =>
          portfolio(`firm-${at}`, [{ name, website: domain }])
        ),
      NO_ALIASES
    );
    expect(company && hasMovedTo(company, landsOn)).toBe(moved);
  });
});

const Named = Schema.Struct({
  domain: Schema.Literals(["alta.com", "alta.io", "al-ta.io", "al.ta.io"]),
  name: Schema.Literals(["Alta", "Alta IO", "Al Ta IO", "\u30A2\u30EB\u30BF"]),
});

describe("withSlugs", () => {
  it.prop(
    "keeps every company at its first address, whoever comes later and whatever it is called then",
    { days: Schema.Array(Schema.Array(Named)) },
    ({ days }) => {
      const held = new Map<string, string>();
      for (const day of days) {
        const listed = [
          ...new Map(day.map((one) => [one.domain, one])).values(),
        ].map((one) => ({ ...one, slug: held.get(one.domain) ?? null }));
        for (const { domain, slug } of withSlugs(listed, held.values())) {
          expect(slug).toBe(held.get(domain) ?? slug);
          expect(slug).not.toBe("");
          held.set(domain, slug);
        }
        expect(new Set(held.values()).size).toBe(held.size);
      }
    },
    { arbitrary: { runs: 400, size: 12 } }
  );
});
