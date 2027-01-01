import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, FileSystem, Layer, Logger } from "effect";

import { discover } from "../src/discover.ts";
import { Records, UNSEARCHED } from "../src/records.ts";
import type { CompanyRecord } from "../src/records.ts";
import { accel } from "../src/vc/accel.ts";
import { ConsiderBoards } from "../src/vc/consider.ts";
import { insight } from "../src/vc/insight.ts";
import { southParkCommons } from "../src/vc/south-park-commons.ts";
import { memory, refuse, web } from "./support.ts";

const FIRMS = [insight, southParkCommons, accel];

const ACME: CompanyRecord = {
  ...UNSEARCHED,
  describedBy: "accel",
  description: "Anvils",
  investors: ["insight-partners", "accel"],
  name: "Acme",
  searched: 0,
  slug: null,
  status: "public",
};

const SOLO: CompanyRecord = {
  ...UNSEARCHED,
  describedBy: "",
  description: "",
  investors: ["insight-partners"],
  name: "Solo",
  searched: 0,
  slug: null,
  status: null,
};

const RECORDED = new Map([
  ["acme.com", ACME],
  ["solo.io", SOLO],
]);

const discovered = Effect.fnUntraced(function* discovered(
  recorded: ReadonlyMap<string, CompanyRecord>,
  answer: Parameters<typeof web>[0],
  runs = 1
) {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped();
  const scripted = web(answer);
  const said: string[] = [];
  const { exit, kept } = yield* Effect.gen(function* discovering() {
    const records = yield* Records;
    yield* Effect.forEach(recorded, ([domain, record]) =>
      records.write(domain, record)
    );
    const ended = yield* Effect.exit(
      Effect.repeat(discover(FIRMS), { times: runs - 1 })
    );
    return { exit: ended, kept: yield* records.read };
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Records.layer(root),
        memory().layer,
        ConsiderBoards.layer,
        Logger.layer([Logger.make(({ message }) => said.push(String(message)))])
      ).pipe(Layer.provideMerge(scripted.layer))
    )
  );
  return {
    asked: scripted.asked.map(({ url }) => url),
    exit,
    kept,
    said: said.join("\n"),
  };
}, Effect.provide(NodeServices.layer));

const landingOn = (url: string) => {
  const response = new Response("<title>Home</title>");
  Object.defineProperty(response, "url", { value: url });
  return response;
};

const southParkListing =
  (
    companies: readonly { readonly domain: string; readonly name: string }[]
  ): Parameters<typeof web>[0] =>
  ({ url }) =>
    ({
      "https://www.southparkcommons.com/companies": new Response(
        `<script id="company-data">${JSON.stringify(
          companies.map(({ domain, name }) => ({
            bio: "",
            name,
            slug: domain,
            stageRank: 1,
          }))
        )}</script>`
      ),
      "https://www.southparkcommons.com/jobs-data.json": Response.json({
        companies: companies.map(({ domain }) => ({
          companyDomain: domain,
          companySlug: domain,
        })),
        jobs: [],
      }),
    })[url] ?? refuse(503);

describe("discover", () => {
  it.effect(
    "keeps investors listing a verified alias on the company that owns the board",
    () =>
      Effect.gen(function* aliases() {
        const { kept } = yield* discovered(
          new Map([
            [
              "acme.com",
              {
                ...ACME,
                override: { aliases: ["acmegroup.com"], why: "Checked" },
              },
            ],
          ]),
          southParkListing([{ domain: "acmegroup.com", name: "Acme Group" }])
        );
        expect([...kept.keys()]).toStrictEqual(["acme.com"]);
        expect(kept.get("acme.com")?.investors).toContain("south-park-commons");
      })
  );

  it.effect(
    "keeps every company recorded for a firm whose portfolio cannot be read",
    () =>
      Effect.gen(function* down() {
        const { exit, kept } = yield* discovered(RECORDED, () => refuse(503));
        expect(Exit.isSuccess(exit)).toBe(true);
        expect(kept).toStrictEqual(RECORDED);
      })
  );

  it.effect(
    "fails once every record is written when a firm answers with a page its connector cannot read",
    () =>
      Effect.gen(function* changed() {
        const { exit, kept } = yield* discovered(RECORDED, ({ url }) =>
          url.startsWith("https://www.southparkcommons.com/")
            ? new Response('<script id="company-data">[{}]</script>')
            : refuse(503)
        );
        expect(Exit.isFailure(exit) && Cause.pretty(exit.cause)).toContain(
          "The pages of South Park Commons no longer"
        );
        expect(kept).toStrictEqual(RECORDED);
      })
  );

  it.effect(
    "records a company under the domain its homepage forwards to, unless a person corrected it",
    () =>
      Effect.gen(function* moved() {
        const { kept } = yield* discovered(
          new Map([
            ["acme.com", ACME],
            ["solo.io", { ...SOLO, override: { why: "Checked" } }],
          ]),
          ({ url }) =>
            ({
              "https://acme.com/": landingOn("https://www.acmeworks.com/"),
              "https://solo.io/": landingOn("https://www.solo.com/"),
            })[url] ?? refuse(503)
        );
        expect([...kept.keys()].toSorted()).toStrictEqual([
          "acmeworks.com",
          "solo.io",
        ]);
        expect(kept.get("acmeworks.com")).toStrictEqual(ACME);
      })
  );

  it.effect(
    "keeps a company's address when it is renamed or another arrives under its name",
    () =>
      Effect.gen(function* arrivals() {
        const { kept } = yield* discovered(
          new Map([
            ["acme.com", ACME],
            ["solo.io", { ...SOLO, investors: ["south-park-commons"] }],
            [
              "unlisted.com",
              {
                ...SOLO,
                investors: ["south-park-commons"],
                name: "Unlisted",
                override: { why: "Checked" },
              },
            ],
          ]),
          southParkListing([
            { domain: "acme.ai", name: "Acme" },
            { domain: "solo.io", name: "Solo Labs" },
            { domain: "unlisted.ai", name: "Unlisted" },
          ])
        );
        expect(
          [...kept].map(([domain, { name, slug }]) => [domain, name, slug])
        ).toStrictEqual([
          ["acme.ai", "Acme", "acme-ai"],
          ["acme.com", "Acme", null],
          ["solo.io", "Solo Labs", "solo"],
          ["unlisted.ai", "Unlisted", "unlisted-ai"],
          ["unlisted.com", "Unlisted", null],
        ]);
      })
  );

  it.effect(
    "takes nothing from a firm that lists another company at the site, or at one forwarding there",
    () =>
      Effect.gen(function* mistaken() {
        const { kept } = yield* discovered(
          new Map([
            [
              "acme.com",
              { ...ACME, override: { notBackedBy: ["accel"], why: "Checked" } },
            ],
            ["oldacme.com", { ...ACME, investors: ["accel"] }],
          ]),
          ({ url }) =>
            url === "https://oldacme.com/"
              ? landingOn("https://acme.com/")
              : refuse(503)
        );
        expect([...kept.keys()]).toStrictEqual(["acme.com"]);
        expect(kept.get("acme.com")).toMatchObject({
          description: "",
          investors: ["insight-partners"],
        });
      })
  );

  it.effect("keeps the last reported status when the investor omits it", () =>
    Effect.gen(function* omitted() {
      const { kept } = yield* discovered(
        new Map([["acme.com", { ...ACME, investors: ["south-park-commons"] }]]),
        southParkListing([{ domain: "acme.com", name: "Acme" }])
      );
      expect(kept.get("acme.com")?.status).toBe("public");
    })
  );

  it.effect(
    "names the companies with a board that stay off the site for want of a status",
    () =>
      Effect.gen(function* unlabelled() {
        const board = { ats: "lever", board: "acme" } as const;
        const { said } = yield* discovered(
          new Map([
            ["acme.com", { ...ACME, board, status: null }],
            [
              "solo.io",
              {
                ...SOLO,
                board,
                override: { fallback: "private", why: "Checked" },
              },
            ],
          ]),
          () => refuse(503)
        );
        expect(said).toContain("the jobs on their boards: Acme. Fix:");
      })
  );

  it.effect(
    "asks a homepage that refused once, and one that was down again next run",
    () =>
      Effect.gen(function* refused() {
        const { asked } = yield* discovered(
          RECORDED,
          ({ url }) => refuse(url === "https://acme.com/" ? 403 : 503),
          2
        );
        expect(
          ["https://acme.com/", "https://solo.io/"].map(
            (homepage) => asked.filter((url) => url === homepage).length
          )
        ).toStrictEqual([1, 2]);
      })
  );
});
