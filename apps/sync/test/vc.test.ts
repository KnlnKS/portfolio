import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";

import {
  listedOn,
  text,
  withBoard,
  withSiteOnly,
} from "../src/vc/connector.ts";
import { consider } from "../src/vc/consider.ts";
import { getro } from "../src/vc/getro.ts";
import { sanity } from "../src/vc/sanity.ts";
import { wordpress } from "../src/vc/wordpress.ts";
import { memory, refuse, serving, web } from "./support.ts";

describe("text", () => {
  it("reads markup as one line of plain words", () => {
    expect(text("<p>Tom &amp; Jerry</p>\n<p>build&nbsp;rockets</p>")).toBe(
      "Tom & Jerry build rockets"
    );
  });
});

describe("listedOn", () => {
  it("calls a company public only when it shows an exchange ticker", () => {
    expect(listedOn("NYSE: SNOW")).toBe("public");
    expect(listedOn("Acquired by Google")).toBeUndefined();
    expect(listedOn("")).toBeUndefined();
  });
});

describe("withBoard", () => {
  it("gives the board's companies the status the site lists them with", () => {
    expect(
      withBoard(
        [
          { name: "Acme, Inc.", status: "acquired" },
          { name: "Solo", status: "public" },
        ],
        [{ name: "acme" }, { name: "Solo", status: "active" }, { name: "New" }]
      ).map(({ name, status }) => [name, status])
    ).toStrictEqual([
      ["Acme, Inc.", "acquired"],
      ["Solo", "public"],
      ["acme", "acquired"],
      ["Solo", "active"],
      ["New", undefined],
    ]);
  });
});

describe("withSiteOnly", () => {
  it.effect("looks up a website only for companies the board lacks", () =>
    Effect.gen(function* siteOnly() {
      const asked: string[] = [];
      const companies = yield* withSiteOnly(
        "firm",
        [{ name: "Acme", website: "acme.com" }],
        [
          { key: "/acme", name: "ACME", status: "public" },
          { description: "Rockets", key: "/orbit", name: "Orbit" },
        ],
        (key) =>
          Effect.sync(() => {
            asked.push(key);
            return "orbit.dev";
          })
      ).pipe(Effect.provide(memory().layer));
      expect(asked).toStrictEqual(["/orbit"]);
      expect(companies).toStrictEqual([
        { name: "Acme", status: "public", website: "acme.com" },
        {
          description: "Rockets",
          name: "Orbit",
          status: undefined,
          website: "orbit.dev",
        },
      ]);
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
      meta: Schema.optional(
        Schema.Struct({ sequence: Schema.optional(Schema.String) })
      ),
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

describe("consider", () => {
  it.effect("signs its searches and follows the jobs to their last page", () =>
    Effect.gen(function* board() {
      const full = Array.from({ length: 1000 }, (_, at) => ({
        applyUrl: `https://jobs.lever.co/acme/${at}`,
        companyDomain: "acme.com",
      }));
      const site = web(({ body, url }) => {
        if (url.endsWith("/jobs")) {
          return new Response('{"csrfToken":"t0k3n"}', {
            headers: { "set-cookie": "session=abc; Path=/" },
          });
        }
        if (url.endsWith("search-companies")) {
          return Response.json({
            companies: [
              { domain: "acme.com", name: "Acme" },
              { domain: "orbit.dev", name: "Orbit" },
              { name: "Stealth" },
            ],
          });
        }
        return Response.json(
          searched(body).meta?.sequence === undefined
            ? { jobs: full, meta: { sequence: "page-2" } }
            : {
                jobs: [
                  {
                    applyUrl: "https://jobs.ashbyhq.com/orbit/1",
                    companyDomain: "orbit.dev",
                  },
                ],
                meta: { sequence: "page-3" },
              }
        );
      });

      const companies = yield* consider("https://jobs.firm.vc", "firm").pipe(
        Effect.provide(site.layer)
      );

      expect(companies).toStrictEqual([
        {
          description: undefined,
          hints: full.slice(0, 5).map(({ applyUrl }) => applyUrl),
          name: "Acme",
          website: "acme.com",
        },
        {
          description: undefined,
          hints: ["https://jobs.ashbyhq.com/orbit/1"],
          name: "Orbit",
          website: "orbit.dev",
        },
        {
          description: undefined,
          hints: undefined,
          name: "Stealth",
          website: undefined,
        },
      ]);
      expect(site.asked.map(({ url }) => url.split("/").at(-1))).toStrictEqual([
        "jobs",
        "search-jobs",
        "search-jobs",
        "search-companies",
      ]);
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
        const site = web(({ url }) => {
          if (url.endsWith("/jobs")) {
            return new Response('{"csrfToken":"t0k3n"}');
          }
          if (url.endsWith("search-companies")) {
            return Response.json({
              companies: [
                { investorSlugs: ["firm"], name: "Acme" },
                { investorSlugs: ["firm", "firm-pe"], name: "Buyout" },
                { name: "Untagged" },
              ],
            });
          }
          return Response.json({ jobs: [], meta: {} });
        });

        const companies = yield* consider("https://jobs.firm.vc", "firm", [
          "firm-pe",
        ]).pipe(Effect.provide(site.layer));

        expect(companies.map(({ name }) => name)).toStrictEqual([
          "Acme",
          "Untagged",
        ]);
      })
  );
});
