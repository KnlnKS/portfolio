import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import { WEBSITES } from "../src/overrides.ts";
import {
  aside,
  exitIn,
  investor,
  siteOnly,
  statusOf,
  text,
  withBoard,
} from "../src/vc/connector.ts";
import type { Listed, PortfolioCompany } from "../src/vc/connector.ts";
import {
  ConsiderSessions,
  consider,
  considerHints,
} from "../src/vc/consider.ts";
import { getro } from "../src/vc/getro.ts";
import { investors } from "../src/vc/registry.ts";
import { sanity } from "../src/vc/sanity.ts";
import { webflow } from "../src/vc/webflow.ts";
import { wordpress } from "../src/vc/wordpress.ts";
import { CONSIDER, memory, refuse, serving, signedIn, web } from "./support.ts";

describe("text", () => {
  it("reads markup as one line of plain words", () => {
    expect(text("<p>Tom &amp; Jerry</p>\n<p>build&nbsp;rockets</p>")).toBe(
      "Tom & Jerry build rockets"
    );
  });
});

describe("investor", () => {
  it("refuses an address it cannot read a domain from", () => {
    expect(investor("Acme", "https://www.acme.vc/team").domain).toBe("acme.vc");
    expect(() => investor("Acme", "acme ventures")).toThrow(/not a URL/u);
  });
});

describe("statusOf", () => {
  it("reads the word in a status field, and nothing longer", () => {
    expect(
      ["Active", "current", " Private ", "Inactive", "Series A", ""].map(
        (word) => statusOf(word)
      )
    ).toStrictEqual([
      "active",
      "active",
      "active",
      "inactive",
      undefined,
      undefined,
    ]);
    expect(
      new Set(
        [
          "Acquired",
          "Exit",
          "Exited",
          "Exits",
          "IPO",
          "M&A",
          "Public",
          "spac",
        ].map((word) => statusOf(word))
      )
    ).toStrictEqual(new Set(["exited"]));
    expect(statusOf("Acquired by Google")).toBeUndefined();
  });
});

describe("exitIn", () => {
  it("finds an exit worded anywhere in a line, or a ticker at its start", () => {
    expect(
      new Set(
        [
          "NYSE: SNOW",
          "Acquired by Google",
          "Aquired by Adobe",
          "Lux investment: 2016 IPO: 2021",
          "Publicly listed: 2021",
          "M&A: Databricks",
          "Majority stake sold to EQT",
          "CoreWeave acquired",
          "Merged with Crunchtime",
          "Acquisition by TaxBit: 2023",
          "Exited January 2025",
        ].map((prose) => exitIn(prose))
      )
    ).toStrictEqual(new Set(["exited"]));
    expect(
      ["", "Lux investment: 2021", "f.k.a. illicopro"].map((prose) =>
        exitIn(prose)
      )
    ).toStrictEqual([undefined, undefined, undefined]);
  });
});

describe("aside", () => {
  it.prop(
    "parts a trailing parenthetical from the name it qualifies",
    {
      gap: Schema.Literals(["", " ", "  "]),
      name: Schema.Literals(["Navan", "Weights & Biases", "A.I. Co", "X"]),
      note: Schema.Literals([
        "formerly TripActions",
        "NYSE: YOU",
        "aka Marble (now Flare)",
      ]),
    },
    ({ gap, name, note }) => {
      expect(aside(`${name}${gap}(${note})`)).toStrictEqual({ name, note });
      expect(aside(name)).toStrictEqual({ name, note: "" });
    }
  );
});

describe("withBoard", () => {
  it.effect(
    "gives the board's companies the status the site lists them with",
    () =>
      Effect.gen(function* joined() {
        const companies = yield* withBoard(
          Effect.succeed<PortfolioCompany[]>([
            { name: "Acme, Inc.", status: "exited" },
            { name: "Solo", status: "inactive" },
          ]),
          Effect.succeed<PortfolioCompany[]>([
            { name: "acme" },
            { name: "Solo", status: "active" },
            { name: "New" },
          ])
        );
        expect(
          companies.map(({ name, status }) => [name, status])
        ).toStrictEqual([
          ["Acme, Inc.", "exited"],
          ["Solo", "inactive"],
          ["acme", "exited"],
          ["Solo", "active"],
          ["New", undefined],
        ]);
      })
  );
});

const websitesFor = (firm: string, pages: Readonly<Record<string, string>>) => {
  const asked: string[] = [];
  return siteOnly(firm, "https://firm.vc", {
    listed: Effect.succeed(
      Object.keys(pages).map((key) => ({ key, name: key }))
    ),
    website: (key) =>
      Effect.sync(() => {
        asked.push(key);
        return key;
      }),
  }).portfolio.pipe(
    Effect.map((companies) => ({
      asked,
      websites: companies.map(({ website }) => website),
    })),
    Effect.provide(memory().layer)
  );
};

describe("siteOnly", () => {
  it.effect("looks up a website only for companies the board lacks", () =>
    Effect.gen(function* lacking() {
      const asked: string[] = [];
      const companies = yield* siteOnly("Firm", "https://firm.vc", {
        board: Effect.succeed([{ name: "Acme", website: "acme.com" }]),
        listed: Effect.succeed<Listed[]>([
          { key: "/acme", name: "ACME", status: "exited" },
          { description: "Rockets", key: "/orbit", name: "Orbit" },
        ]),
        website: (key) =>
          Effect.sync(() => {
            asked.push(key);
            return "orbit.dev";
          }),
      }).portfolio.pipe(Effect.provide(memory().layer));
      expect(asked).toStrictEqual(["/orbit"]);
      expect(companies).toStrictEqual([
        { name: "Acme", status: "exited", website: "acme.com" },
        { description: "Rockets", name: "Orbit", website: "orbit.dev" },
      ]);
    })
  );

  it.effect(
    "takes an investor's websites checked by hand instead of asking its pages",
    () =>
      Effect.gen(function* checked() {
        const firms = new Map(
          investors.map(({ investor: firm }) => [firm.slug, firm.name])
        );
        expect(
          Object.keys(WEBSITES).filter((slug) => !firms.has(slug))
        ).toStrictEqual([]);
        for (const [slug, pages] of Object.entries(WEBSITES)) {
          expect(
            yield* websitesFor(firms.get(slug) ?? "", pages)
          ).toStrictEqual({ asked: [], websites: Object.values(pages) });
          expect(
            (yield* websitesFor("Another Investor", pages)).asked
          ).toStrictEqual(Object.keys(pages));
        }
      })
  );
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

const searched = Schema.decodeSync(
  Schema.fromJsonString(
    Schema.Struct({
      page: Schema.optional(Schema.Int),
    })
  )
);

describe("getro", () => {
  it.effect("reads every page of twelve the first page counts", () =>
    Effect.gen(function* everyPage() {
      const site = web(({ body }) => {
        const { page } = searched(body);
        return Response.json({
          results: {
            companies: [{ domain: `p${page}.com`, name: `P${page}` }],
            count: 25,
          },
        });
      });
      const companies = yield* getro(7).pipe(Effect.provide(site.layer));
      expect(companies).toStrictEqual([
        { description: undefined, name: "P0", website: "p0.com" },
        { description: undefined, name: "P1", website: "p1.com" },
        { description: undefined, name: "P2", website: "p2.com" },
      ]);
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

describe("sanity", () => {
  it.effect("unwraps the result of an escaped query", () =>
    Effect.gen(function* queried() {
      const site = serving({
        "https://abc.apicdn.sanity.io/v2023-08-01/data/query/production?query=*%5B_type%3D%3D%22company%22%5D":
          { result: [{ id: 1 }] },
      });
      const found = yield* sanity(
        "abc",
        '*[_type=="company"]',
        Schema.Array(Post)
      ).pipe(Effect.provide(site.layer));
      expect(found).toStrictEqual([{ id: 1 }]);
    })
  );
});

const listedAt = (company: string) => ({
  board: "firm",
  company,
  origin: CONSIDER,
});

describe("consider", () => {
  it.effect(
    "signs its search and notes where each company's jobs are listed",
    () =>
      Effect.gen(function* board() {
        const site = signedIn(() =>
          Response.json({
            companies: [
              { domain: "acme.com", id: "Acme Inc", name: "Acme" },
              { id: "Stealth", name: "Stealth" },
            ],
          })
        );

        const companies = yield* consider(CONSIDER, "firm").pipe(
          Effect.provide(site.layer)
        );

        expect(companies).toStrictEqual([
          {
            consider: listedAt("Acme Inc"),
            description: undefined,
            name: "Acme",
            website: "acme.com",
          },
          {
            consider: listedAt("Stealth"),
            description: undefined,
            name: "Stealth",
            website: undefined,
          },
        ]);
        expect(
          site.asked.map(({ url }) => url.split("/").at(-1))
        ).toStrictEqual(["jobs", "search-companies"]);
        expect(site.asked[1]?.headers).toMatchObject({
          cookie: "session=abc",
          "x-csrf-token": "t0k3n",
        });
      })
  );

  it.effect(
    "leaves out companies held by a fund the firm shares its board with",
    () =>
      Effect.gen(function* board() {
        const site = signedIn(() =>
          Response.json({
            companies: [
              { id: "Acme", investorSlugs: ["firm"], name: "Acme" },
              {
                id: "Buyout",
                investorSlugs: ["firm", "firm-pe"],
                name: "Buyout",
              },
              { id: "Untagged", name: "Untagged" },
            ],
          })
        );

        const companies = yield* consider(CONSIDER, "firm", ["firm-pe"]).pipe(
          Effect.provide(site.layer)
        );

        expect(companies.map(({ name }) => name)).toStrictEqual([
          "Acme",
          "Untagged",
        ]);
      })
  );
});

describe("considerHints", () => {
  it.effect("signs in once per board and asks for each company's jobs", () =>
    Effect.gen(function* hints() {
      const site = signedIn(() =>
        Response.json({
          jobs: [{ applyUrl: "https://jobs.lever.co/acme/1" }, {}],
        })
      );

      const found = yield* considerHints([
        listedAt("Acme"),
        listedAt("Orbit"),
      ]).pipe(Effect.provide([site.layer, ConsiderSessions.layer]));

      expect(found).toStrictEqual([
        "https://jobs.lever.co/acme/1",
        "https://jobs.lever.co/acme/1",
      ]);
      expect(site.asked.map(({ body }) => body)).toStrictEqual([
        "",
        ...["Acme", "Orbit"].map((company) =>
          JSON.stringify({
            board: { id: "firm", isParent: true },
            meta: { size: 5 },
            query: { companies: [company] },
          })
        ),
      ]);
    })
  );

  it.effect("gives no hints from a board that refuses it, asking it once", () =>
    Effect.gen(function* refused() {
      const site = web(() => refuse(403));

      const found = yield* considerHints([
        listedAt("Acme"),
        listedAt("Orbit"),
      ]).pipe(Effect.provide([site.layer, ConsiderSessions.layer]));

      expect(found).toStrictEqual([]);
      expect(site.asked).toHaveLength(1);
    })
  );
});
