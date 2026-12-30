import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { DESCRIBED_BEST_BY, OWN_SITE } from "../src/companies.ts";
import { companyDomain } from "../src/url.ts";
import { atomico } from "../src/vc/atomico.ts";
import { benchmark } from "../src/vc/benchmark.ts";
import { capitalgCompanies } from "../src/vc/capitalg.ts";
import { ciscoCompanies } from "../src/vc/cisco-investments.ts";
import { text } from "../src/vc/connector.ts";
import type { VcConnector } from "../src/vc/connector.ts";
import { ConsiderBoards } from "../src/vc/consider.ts";
import { crvStatus } from "../src/vc/crv.ts";
import { generalAtlantic } from "../src/vc/general-atlantic.ts";
import { gvStatus } from "../src/vc/gv.ts";
import { initializedStatus } from "../src/vc/initialized.ts";
import { formOf, m12Status } from "../src/vc/m12.ts";
import { madronaCompanies } from "../src/vc/madrona.ts";
import { matrix } from "../src/vc/matrix.ts";
import { menlo } from "../src/vc/menlo.ts";
import { neaStatus } from "../src/vc/nea.ts";
import { nextList } from "../src/vc/next.ts";
import { paradigmCompanies } from "../src/vc/paradigm.ts";
import {
  qualcommStatus,
  qualcommVentures,
  qualcommWebsite,
} from "../src/vc/qualcomm-ventures.ts";
import { investors } from "../src/vc/registry.ts";
import { sanityCompanies } from "../src/vc/sanity.ts";
import { sapphireStatus } from "../src/vc/sapphire.ts";
import { southParkCommons } from "../src/vc/south-park-commons.ts";
import { threshold } from "../src/vc/threshold.ts";
import { tigerGlobal } from "../src/vc/tiger-global.ts";
import { webflow } from "../src/vc/webflow.ts";
import { wordpress } from "../src/vc/wordpress.ts";
import { memory, readEach, refuse, serving, web } from "./support.ts";

describe("crvStatus", () => {
  it("reads the latest line of a company's timeline", () => {
    readEach(crvStatus, {
      "": undefined,
      "2013  - Founded": undefined,
      "2018  - Partnered": "private",
      "May 2018 - Acquired by Cisco": "acquired",
      "November 2021 - IPO (BRDS)": "public",
    });
  });
});

describe("gvStatus", () => {
  it("reads GV's buyer field, setting aside the company's own purchases", () => {
    readEach(gvStatus, {
      "Acquired by Elastic, 2021": "acquired",
      "Acquired in 2019": "acquired",
      "GI Partners and TA Associates, 2025": undefined,
      "NASDAQ: ARMO<br>Acquired by Eli Lilly, 2018": "acquired",
      "NASDAQ: HOOD": "public",
      "NASDAQ: RVMD, Acquired EQRx 2023": "public",
    });
  });
});

describe("m12Status", () => {
  it("reads a stage as private, and says nothing of how an exited company left", () => {
    readEach(m12Status, {
      "": undefined,
      active: "private",
      early: "private",
      exited: undefined,
      growth: "private",
    });
  });
});

describe("formOf", () => {
  it("names each nested value by its path in brackets, as PHP reads a form, with nulls left empty", () => {
    expect(
      formOf({
        query: { paged: null, post_type: "portfolio", tax: [{ terms: [7] }] },
        widget_settings: { lazy: false, posts_num: 40 },
      })
    ).toStrictEqual({
      "query[paged]": "",
      "query[post_type]": "portfolio",
      "query[tax][0][terms][0]": "7",
      "widget_settings[lazy]": "false",
      "widget_settings[posts_num]": "40",
    });
  });
});

describe("initializedStatus", () => {
  it("reads a sale named right after the company, and nothing said later on", () => {
    readEach(initializedStatus, {
      "Algolia, the search API, is used by thousands of companies.": undefined,
      "Athelas, merged with Commure, is medical testing.": "acquired",
      "Cron, acquired by Notion, is the next-generation calendar.": "acquired",
      "Ramp is spend management that helps finance teams, acquired or not.":
        undefined,
      "Shopkick, a rewards app, was acquired by SK Telecom.": undefined,
    });
  });
});

const capitalgCard = (name: string, href: string, badge = "") => `
  <li><a class="card_4kO2y" href="${href}" aria-label="${name}">
    ${badge && `<span class="badge_wlGpb size:tag">${badge}</span>`}
    <span data-slot="find-name">${name}</span>
  </a></li>`;

describe("capitalgCompanies", () => {
  it("lists a featured company once, and takes one as private unless its badge says how it left", () => {
    const grid = [
      capitalgCard("Stripe", "/portfolio/stripe/"),
      capitalgCard("Mecka", "/portfolio/mecka/", "NEW"),
      capitalgCard("Duolingo", "/portfolio/duolingo/", "IPO"),
      capitalgCard("Looker", "https://cloud.google.com/looker", "ACQUIRED"),
      capitalgCard("Vague", "https://vague.com/", "EXITED"),
      capitalgCard("Stripe", "/portfolio/stripe/"),
      '<a href="/insights/stripe/">Our investment in Stripe</a>',
    ].join("");

    expect(
      capitalgCompanies(grid).map(({ key, name, status }) => [
        name,
        key,
        status,
      ])
    ).toStrictEqual([
      ["Stripe", "https://capitalg.com/portfolio/stripe/", "private"],
      ["Mecka", "https://capitalg.com/portfolio/mecka/", "private"],
      ["Duolingo", "https://capitalg.com/portfolio/duolingo/", "public"],
      ["Looker", "https://cloud.google.com/looker", "acquired"],
      ["Vague", "https://vague.com/", undefined],
    ]);
  });
});

describe("paradigmCompanies", () => {
  it("reads each entry once by its website, without the token a name ends in", () => {
    const page = [
      "# Investments",
      "- [Hyperliquid (HYPE)](https://app.hyperliquid.xyz/) — Trading platform",
      "- [Trade[XYZ]](https://trade.xyz/) — Trading — onchain",
      "- [Harmonic](https://harmonic.fun) — Reasoning lab",
      "- [Harmonic](https://harmonic.gg/) — Block building",
      "- [Ventuals (formerly Shadow)](http://ventuals.com/)",
      "- [Hyperliquid (HYPE)](https://app.hyperliquid.xyz/) — Trading platform",
      "[All Careers](/careers)",
    ].join("\n");

    expect(
      paradigmCompanies(page).map(({ description, name, website }) => [
        name,
        website,
        description,
      ])
    ).toStrictEqual([
      ["Hyperliquid", "https://app.hyperliquid.xyz/", "Trading platform"],
      ["Trade[XYZ]", "https://trade.xyz/", "Trading — onchain"],
      ["Harmonic", "https://harmonic.fun", "Reasoning lab"],
      ["Harmonic", "https://harmonic.gg/", "Block building"],
      ["Ventuals (formerly Shadow)", "http://ventuals.com/", undefined],
    ]);
  });
});

const portfolioFrom = (
  { portfolio }: VcConnector,
  pages: Record<string, string>
) => {
  const site = web(({ url }) => {
    const page = pages[url];
    return page === undefined ? refuse(404) : new Response(page);
  });
  return portfolio.pipe(
    Effect.provide([site.layer, memory().layer, ConsiderBoards.layer])
  );
};

const getroPage = (names: string[]) =>
  JSON.stringify({
    results: {
      companies: names.map((name) => ({ name })),
      count: names.length,
    },
  });

const nextPage = (pageProps: unknown) =>
  `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script>`;

it.effect(
  "takes only Atomico’s cumulative final page and preserves exits on the hiring board",
  () =>
    Effect.gen(function* partnerships() {
      const site = "https://atomico.com/partners";
      const active = {
        name: "Active",
        slug: "active",
        status: { name: "Current" },
      };
      const exited = { name: "Past", slug: "past", status: { name: "Exited" } };
      const rows = yield* portfolioFrom(atomico, {
        [site]: nextPage({ filteredContent: { count: 2, data: [active] } }),
        [`${site}?page=2`]: nextPage({
          filteredContent: { count: 2, data: [active, exited] },
        }),
        [`${site}/active`]: nextPage({
          sidebar: { socials: { website: { url: "https://active.io/ " } } },
        }),
        [`${site}/past`]: nextPage({ sidebar: { socials: null } }),
        "https://api.getro.com/api/v2/collections/36986/search/companies":
          getroPage(["Past"]),
      });
      expect(rows).toMatchObject([
        { name: "Active", status: "private", website: "https://active.io/" },
        { name: "Past", exited: true, status: undefined },
      ]);
    })
);

it.effect(
  "reads the complete Threshold tab once even when another tab repeats the company",
  () =>
    Effect.gen(function* tabs() {
      const card = `<div class="company_collection-item"><div class="text-size-xlarge">One</div>
      <div class="text-weight-bold">M&amp;A</div><div class="text-weight-bold">M&amp;A</div>
      <a href="https://one.co">Company website</a></div>`;
      const rows = yield* portfolioFrom(threshold, {
        "https://threshold.vc/portfolio": `<div data-w-tab="Tab 2">${card}</div><div data-w-tab="Tab 4">${card}</div>`,
        "https://jobs.threshold.vc/companies": '{"csrfToken":"t"}',
        "https://jobs.threshold.vc/api-boards/search-companies":
          '{"companies":[]}',
      });
      expect(rows).toMatchObject([
        { name: "One", status: "acquired", website: "https://one.co" },
      ]);
    })
);

it.effect(
  "keeps Menlo’s cards and looks up only the extra WordPress companies",
  () =>
    Effect.gen(function* profiles() {
      const api = "https://menlovc.com/wp-json";
      const link = "https://menlovc.com/portfolio/other/";
      const rows = yield* portfolioFrom(menlo, {
        [`${api}/menlovc/v1/portfolio`]: JSON.stringify({
          data: '<div data-module="card-company"><h3 class="h5">One</h3><a class="portfolio-details-link" href="https://one.co"></a></div>',
        }),
        [`${api}/wp/v2/portfolios?per_page=100&page=1&_fields=link,title`]:
          JSON.stringify([
            {
              title: { rendered: "One Inc." },
              link: "https://menlovc.com/portfolio/one/",
            },
            { title: { rendered: "Two &amp; Co" }, link },
          ]),
        [link]:
          '<a class="portfolio-details-text" href="https://two.co"></a><h2>Milestones</h2><ul><li>IPO</li></ul><aside>Acquired</aside>',
        "https://api.getro.com/api/v2/collections/767/search/companies":
          getroPage(["Three"]),
      });
      expect(rows).toMatchObject([
        { name: "One", website: "https://one.co" },
        { name: "Two & Co", website: "https://two.co", status: "public" },
        { name: "Three" },
      ]);
    })
);

const generalAtlanticItem = (name: string, website: string, exit: string) => `
  <div class="investments-item">
    <figure class="investments-item__company"><img alt="${name}"></figure>
    <p class="investments-item__description">${name} builds.<br>
      <a class="view-site" href="${website}">View Site</a></p>
    <p class="investments-item__exit">${exit}</p>
  </div>`;

describe("generalAtlantic", () => {
  it.effect(
    "follows the page numbers to the last, and takes an exit in 1970 as none and a later one as no status",
    () =>
      Effect.gen(function* everyPage() {
        const page = "https://www.generalatlantic.com/investments/?pg=";
        const companies = yield* portfolioFrom(generalAtlantic, {
          [`${page}1`]: `${generalAtlanticItem("Starian", " https://starian.com.br/", "1970")}
            <div class="pagination"><a data-page="2">Load More</a></div>`,
          [`${page}2`]: generalAtlanticItem(
            "Torex Retail",
            "https://www.oracle.com/hospitality",
            "2012"
          ),
        });
        expect(
          companies.map(({ description, ...company }) => ({
            ...company,
            description: text(description ?? ""),
          }))
        ).toStrictEqual([
          {
            description: "Starian builds.",
            exited: false,
            name: "Starian",
            status: "private",
            website: "https://starian.com.br/",
          },
          {
            description: "Torex Retail builds.",
            exited: true,
            name: "Torex Retail",
            status: undefined,
            website: "https://www.oracle.com/hospitality",
          },
        ]);
      })
  );
});

const ciscoCard = (name: string, type: string, standing: string) => `
  <div class="portfolio-card" data-investment_type="${type}" data-investment_status="${standing}">
    <a href="/portfolio/${name}"><img alt="${name} logo"></a>
  </div>`;

describe("ciscoCompanies", () => {
  it("leaves out the funds Cisco backs, however they are filed, and takes an exit as no status", () => {
    const grid = [
      ciscoCard("Cohere", "direct_investment", "active"),
      ciscoCard("Elastica", "direct_investment", "exit"),
      ciscoCard("Lyra Fund II", "vc_fund", "active"),
      ciscoCard("Walden International", "direct_investment", "active"),
    ].join("");

    expect(ciscoCompanies(grid)).toStrictEqual([
      {
        exited: false,
        key: "https://www.ciscoinvestments.com/portfolio/Cohere",
        name: "Cohere",
        status: "private",
      },
      {
        exited: true,
        key: "https://www.ciscoinvestments.com/portfolio/Elastica",
        name: "Elastica",
        status: undefined,
      },
    ]);
  });
});

describe("qualcommStatus", () => {
  it("takes the latest of the statuses a company is filed under, in either order", () => {
    const active = "company-status-active";
    expect(
      [
        [active],
        [active, "company-status-ipo"],
        ["company-status-ipo", active],
        ["company-status-ipo", "company-status-acquired"],
        ["company-sector-ai"],
      ].map(qualcommStatus)
    ).toStrictEqual(["private", "public", "public", "acquired", undefined]);
  });
});

const websitePrintedAs = (address: string) =>
  qualcommWebsite(
    `<h2>Orbital</h2><p>${address}</p><p><a href="https://news.com">News</a></p>`
  );

describe("qualcommWebsite", () => {
  it("takes the address's own link, not the ones the site's editor made of its letters", () => {
    expect(
      websitePrintedAs(
        '<a href="http://www.ring.com">ww</a><a href="http://orbital.cn/">w.orbital.com</a>'
      )
    ).toBe("http://orbital.cn/");
  });

  it("takes the address as printed when no link leads to a company", () => {
    expect(
      [
        '<a href="https://zoom.us/">www. orbital.co m</a>',
        '<a href="https://https://www.orbital.com/">www.orbital.com</a>',
        '<a href="https://www.crunchbase.com/organization/orbital">www.orbital.com</a>',
      ].map(websitePrintedAs)
    ).toStrictEqual(Array.from({ length: 3 }, () => "www.orbital.com"));
  });

  it("gives none when no address follows the name", () => {
    expect(
      qualcommWebsite("<h2>Orbital</h2><ul><li>Active</li></ul>")
    ).toBeUndefined();
  });
});

describe("qualcommVentures", () => {
  it.effect("reads a post whose description is missing", () =>
    Effect.gen(function* bare() {
      const site = web(() =>
        Response.json([
          {
            class_list: ["company-status-active"],
            content: { rendered: "<h2>Orbital</h2><p>www.orbital.com</p>" },
            title: { rendered: "Orbital" },
            yoast_head_json: [],
          },
        ])
      );
      const companies = yield* qualcommVentures.portfolio.pipe(
        Effect.provide([site.layer, memory().layer, ConsiderBoards.layer])
      );
      expect(companies).toStrictEqual([
        {
          description: undefined,
          name: "Orbital",
          status: "private",
          website: "www.orbital.com",
        },
      ]);
    })
  );
});

const matrixRow = (name: string, website: string, categories: string[]) => `
  <div data-item="all">
    <a class="text-size-large" href="${website}">${name}</a>
    ${categories.map((category) => `<div fs-list-field="category">${category}</div>`).join("")}
  </div>`;

describe("matrix", () => {
  it.effect(
    "reads how a company left from its categories, and one that has not as private",
    () =>
      Effect.gen(function* exits() {
        const companies = yield* portfolioFrom(matrix, {
          "https://matrix.vc/": `<div><div class="main-investments-list" data-list="all">
            ${matrixRow("Canva", "https://www.canva.com/", ["B2B", "AI"])}
            ${matrixRow("Veritas", "https://www.fool.com/veritas", ["Infrastructure", "IPO"])}
            ${matrixRow("JBoss", "https://www.redhat.com/", ["Acquired", "B2B"])}
          </div></div>`,
        });
        expect(companies).toStrictEqual([
          {
            exited: false,
            name: "Canva",
            status: "private",
            website: "https://www.canva.com/",
          },
          {
            exited: true,
            name: "Veritas",
            status: "public",
            website: "https://www.fool.com/veritas",
          },
          {
            exited: true,
            name: "JBoss",
            status: "acquired",
            website: "https://www.redhat.com/",
          },
        ]);
      })
  );
});

describe("the firms whose companies are checked by hand", () => {
  it.effect("give each company once, by a domain that can identify it", () =>
    Effect.gen(function* domains() {
      for (const firm of [benchmark, tigerGlobal]) {
        const websites = (yield* portfolioFrom(firm, {})).map(
          ({ website }) => website
        );
        expect(websites.map(companyDomain)).toStrictEqual(websites);
        expect(new Set(websites).size).toBe(websites.length);
      }
    })
  );
});

const madronaCard = (name: string, journey: string) => `
  <li class="post_item" id="${name}">
    <div class="co_name">${name}</div>
    <div class="co_journey">
      <div class="section_title">Investment Journey</div>${journey}
    </div>
    <div class="co_links">
      <a href="https://jobs.madrona.com/companies/${name}">Jobs</a>
      <a href="https://${name}.com">Website</a>
    </div>
  </li>`;

describe("madronaCompanies", () => {
  it("reads how a company left from the lines under its journey's heading, for those the exits page shows", () => {
    const sold = madronaCard("sold", "Acquired by Workday<br>Public Oct. 2021");
    const listed = madronaCard("listed", "Public April 2018<br>NYSE: SMAR");
    const quiet = madronaCard("quiet", "");
    const held = madronaCard("held", "Acquired by nobody yet");
    expect(
      madronaCompanies(sold + listed + quiet + held, sold + listed + quiet)
    ).toStrictEqual(
      [
        ["sold", "acquired"],
        ["listed", "public"],
        ["quiet", undefined],
        ["held", "private"],
      ].map(([name, status]) => ({
        description: "",
        name,
        status,
        website: `https://${name}.com`,
      }))
    );
  });
});

describe("neaStatus", () => {
  it("reads the status NEA's list gives, then how a company left", () => {
    readEach(neaStatus, {
      "": undefined,
      "Acquired by Concentra": "acquired",
      "Acquired. Acquired by Johnson & Johnson": "acquired",
      "IPO/Acquired. Acquired by Abbott": "acquired",
      "IPO/Public. NASDAQ: ACAD": "public",
      "NASDAQ: VIRX": "public",
      Private: "private",
    });
  });
});

describe("sapphireStatus", () => {
  it("reads a card's filter classes, a sale after a listing as the sale", () => {
    readEach(sapphireStatus, {
      "filter__domain filter__ma filter__ipo": "acquired",
      "filter__domain filter__region": undefined,
      "filter__ipo filter__category": "public",
      "filter__private filter__stage": "private",
    });
  });
});

const inline = (id: string, value: unknown) =>
  `<script id="${id}">${JSON.stringify(value)}</script>`;

const atStage = (slug: string, stageRank: number) => ({
  bio: "",
  name: slug,
  slug,
  stageRank,
});

describe("southParkCommons", () => {
  it.effect(
    "takes only the acquired stage as a status, and a website from a company's jobs before its page",
    () =>
      Effect.gen(function* stages() {
        const site = "https://www.southparkcommons.com";
        const companies = yield* portfolioFrom(southParkCommons, {
          [`${site}/companies`]: inline("company-data", [
            atStage("growing", 1),
            atStage("sold", 8),
            atStage("listed", 9),
          ]),
          [`${site}/companies/listed`]: "<p>No links</p>",
          [`${site}/companies/sold`]:
            '<section data-section="company-hero"><a href="https://sold.com">Website</a></section>',
          [`${site}/jobs-data.json`]: JSON.stringify({
            companies: [
              { companyDomain: "another.com", companySlug: "another" },
              { companyDomain: "growing.com", companySlug: "growing" },
            ],
            jobs: [{ company: 1, url: "https://jobs.lever.co/growing/1" }],
          }),
        });

        expect(
          companies.map(({ hints, name, status, website }) => [
            name,
            status,
            website,
            hints,
          ])
        ).toStrictEqual([
          [
            "growing",
            undefined,
            "growing.com",
            ["https://jobs.lever.co/growing/1"],
          ],
          ["sold", "acquired", "https://sold.com", undefined],
          ["listed", undefined, undefined, undefined],
        ]);
      })
  );
});

describe("DESCRIBED_BEST_BY", () => {
  it("ranks only investors that are registered, and the sources beside them", () => {
    const known = new Set([
      ...investors.map(({ investor: firm }) => firm.slug),
      "getro",
      "consider",
      OWN_SITE,
    ]);
    expect(DESCRIBED_BEST_BY.filter((slug) => !known.has(slug))).toStrictEqual(
      []
    );
  });
});

const Post = Schema.Struct({ id: Schema.Int });

const posts = (count: number) =>
  Array.from({ length: count }, (_, id) => ({ id }));

const pageOf = (url: string) => Number(new URL(url).searchParams.get("page"));

const everyPost = (answer: (page: number) => Response) => {
  const site = web(({ url }) => answer(pageOf(url)));
  return wordpress("https://firm.vc", "company", "id", Post).pipe(
    Effect.map((found) => ({ found: found.length, pages: site.asked.length })),
    Effect.provide(site.layer)
  );
};

describe("wordpress", () => {
  it.effect("stops at the first page that is not full", () =>
    Effect.gen(function* short() {
      const read = yield* everyPost((page) =>
        Response.json(posts(page === 1 ? 100 : 7))
      );
      expect(read).toStrictEqual({ found: 107, pages: 2 });
    })
  );

  it.effect("takes a refusal past the last full page as the end", () =>
    Effect.gen(function* exact() {
      const read = yield* everyPost((page) =>
        page === 1 ? Response.json(posts(100)) : refuse(400)
      );
      expect(read).toStrictEqual({ found: 100, pages: 2 });
    })
  );

  it.effect("fails when the first page is refused", () =>
    Effect.gen(function* refused() {
      const failure = yield* Effect.flip(everyPost(() => refuse(400)));
      expect(failure.status).toBe(400);
    })
  );
});

const PORTFOLIO = "https://firm.vc/portfolio";

const FIRST = `
  <div>
    <ul class="companies"><li><a href="/a">A</a></li><li>Unlinked</li></ul>
    <a class="w-pagination-next" href="?companies_page=2">Next</a>
  </div>
  <div>
    <ul class="funds"></ul>
    <a class="w-pagination-next" href="?funds_page=2">Next</a>
  </div>`;

const LAST = `<div><ul class="companies"><li><a href="/c">C</a></li></ul></div>`;

describe("webflow", () => {
  it.effect(
    "follows the list's own next link and keys each row by its page",
    () =>
      Effect.gen(function* everyPage() {
        const site = web(
          ({ url }) => new Response(url === PORTFOLIO ? FIRST : LAST)
        );
        const rows = yield* webflow(PORTFOLIO, ".companies", "a", (row) => ({
          name: row.text(),
        })).pipe(Effect.provide(site.layer));
        expect(rows).toStrictEqual([
          { key: "https://firm.vc/a", name: "A" },
          { key: "https://firm.vc/c", name: "C" },
        ]);
        expect(site.asked.map(({ url }) => url)).toStrictEqual([
          PORTFOLIO,
          `${PORTFOLIO}?companies_page=2`,
        ]);
      })
  );
});

const pushed = (rows: string, splitAt: number) =>
  [rows.slice(0, splitAt), rows.slice(splitAt)]
    .map(
      (chunk) =>
        `<script>self.__next_f.push([1,${JSON.stringify(chunk)}])</script>`
    )
    .join("");

describe("nextList", () => {
  it.effect(
    "finds the first list whose items are objects, one of them with a key, in the rows a Next.js page streams across chunks",
    () =>
      Effect.gen(function* found() {
        const rows = [
          '1:I[123,["a"],"default"]',
          '2:["$","nav",null,{"links":[{"href":"/"}]}]',
          '3:["$","a",null,{"website":"firm.vc"}]',
          '4:["$","$L5",null,{"companies":[{"name":"A"},{"name":"B","website":"b.com"}]}]',
        ].join("\n");
        const page = pushed(rows, rows.indexOf('"website"'));
        const site = web(() => new Response(page));
        const Item = Schema.Struct({ name: Schema.String });
        const companies = yield* nextList(
          "https://firm.vc",
          "website",
          Item
        ).pipe(Effect.provide(site.layer));
        const missing = yield* nextList("https://firm.vc", "url", Item).pipe(
          Effect.flip,
          Effect.provide(site.layer)
        );
        expect(companies).toStrictEqual([{ name: "A" }, { name: "B" }]);
        expect(missing.url).toBe("https://firm.vc");
      })
  );
});

describe("sanityCompanies", () => {
  it.effect(
    "escapes its query and reads each status the way its firm words it",
    () =>
      Effect.gen(function* queried() {
        const site = serving({
          "https://abc.apicdn.sanity.io/v2023-08-01/data/query/production?query=*%5B_type%3D%3D%22company%22%5D":
            {
              result: [
                { name: "A", status: "2018 - Partnered" },
                { name: "B", status: null },
              ],
            },
        });
        const found = yield* sanityCompanies(
          "abc",
          '*[_type=="company"]',
          crvStatus
        ).pipe(Effect.provide(site.layer));
        expect(found).toStrictEqual([
          { name: "A", status: "private" },
          { name: "B", status: undefined },
        ]);
      })
  );
});
