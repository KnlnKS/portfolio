import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { WEBSITES } from "../src/overrides.ts";
import {
  exitIn,
  investor,
  lookedUp,
  stageStatus,
  statusOf,
  text,
  withBoard,
} from "../src/vc/connector.ts";
import type { PortfolioCompany } from "../src/vc/connector.ts";
import { investors } from "../src/vc/registry.ts";
import { memory, readEach } from "./support.ts";

describe("text", () => {
  it("reads markup as one line of plain words", () => {
    expect(text("<p>Tom &amp; Jerry</p>\n<p>build&nbsp;rockets</p>")).toBe(
      "Tom & Jerry build rockets"
    );
  });
});

describe("statusOf", () => {
  it("reads the word in a status field, and nothing longer or vaguer", () => {
    readEach(statusOf, {
      " Private ": "private",
      Acquired: "acquired",
      "Acquired by Google": undefined,
      Active: "private",
      Exit: undefined,
      Exited: undefined,
      IPO: "public",
      "IPO/Acquired": undefined,
      Inactive: "inactive",
      "M&A": "acquired",
      Public: "public",
      "Series A": undefined,
      current: "private",
      spac: "public",
    });
  });
});

describe("exitIn", () => {
  it("finds how a company was absorbed or listed, worded anywhere in a line, or a ticker at its start", () => {
    readEach(exitIn, {
      "": undefined,
      "Acquired by Google": "acquired",
      "Acquisition by TaxBit: 2023": "acquired",
      "Aquired by Adobe": "acquired",
      "CoreWeave acquired": "acquired",
      "Exited January 2025": undefined,
      "Lux investment: 2016 IPO: 2021": "public",
      "Lux investment: 2021": undefined,
      "M&A: Databricks": "acquired",
      "Majority stake sold to EQT": undefined,
      "Merged with Crunchtime": "acquired",
      "NASDAQ: POSH; later acquired by Naver": "acquired",
      "NYSE: SNOW": "public",
      "Nasdaq: FEYE": "public",
      "Note: f.k.a. illicopro": undefined,
      "Publicly listed: 2021": "public",
    });
  });
});

describe("stageStatus", () => {
  it("reads a funding stage as private unless it names an exit", () => {
    readEach(stageStatus, {
      "": undefined,
      acquired: "acquired",
      ipo: "public",
      "pre-seed": "private",
      "series-e": "private",
    });
  });
});

describe("withBoard", () => {
  it.effect(
    "lists a company on both once, with the board's website and the site's words for it unless only the board's are 40 to 160 characters",
    () =>
      Effect.gen(function* joined() {
        const rambling = "Orbit launches rockets. ".repeat(8).trim();
        const fitting = "Orbit launches small satellites into low Earth orbit.";
        const companies = yield* withBoard(
          Effect.succeed<PortfolioCompany[]>([
            {
              description: "",
              name: "Acme, Inc.",
              status: "acquired",
              website: "acme.de",
            },
            { description: "Rockets", name: "Orbit" },
            { description: rambling, name: "Orbital" },
            { name: "Solo", status: "inactive", website: "solo.dev" },
          ]),
          Effect.succeed<PortfolioCompany[]>([
            {
              copy: "getro",
              description: "Anvils",
              name: "acme",
              website: "acme.com",
            },
            {
              copy: "getro",
              description: "Satellites",
              name: "ORBIT",
              website: "orbit.space",
            },
            {
              copy: "getro",
              description: fitting,
              name: "Orbital",
              website: "orbital.space",
            },
            { name: "New", website: "new.io" },
          ])
        );
        expect(companies).toStrictEqual([
          { name: "Solo", status: "inactive", website: "solo.dev" },
          {
            copy: "getro",
            description: "Anvils",
            name: "Acme, Inc.",
            status: "acquired",
            website: "acme.com",
          },
          {
            copy: undefined,
            description: "Rockets",
            name: "Orbit",
            status: undefined,
            website: "orbit.space",
          },
          {
            copy: "getro",
            description: fitting,
            name: "Orbital",
            status: undefined,
            website: "orbital.space",
          },
          { name: "New", website: "new.io" },
        ]);
      })
  );
});

const websitesFor = (firm: string, pages: Readonly<Record<string, string>>) =>
  lookedUp(
    investor(firm, "https://firm.vc"),
    Effect.succeed(Object.keys(pages).map((key) => ({ key, name: key }))),
    (key) => Effect.succeed({ description: key, website: key })
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ description, website }) => [description, website])
    ),
    Effect.provide(memory().layer)
  );

describe("lookedUp", () => {
  it.effect(
    "takes the name and status a company's page gives over the listing's",
    () =>
      Effect.gen(function* named() {
        const companies = yield* lookedUp(
          investor("Firm", "https://firm.vc"),
          Effect.succeed([
            { key: "named", name: "", status: "private" as const },
            { key: "bare", name: "Bare" },
          ]),
          (key) =>
            Effect.succeed(
              key === "named"
                ? { name: "Orbital", status: "acquired" as const }
                : {}
            )
        ).pipe(Effect.provide(memory().layer));
        expect(
          companies.map(({ name, status }) => [name, status])
        ).toStrictEqual([
          ["Orbital", "acquired"],
          ["Bare", undefined],
        ]);
      })
  );

  it.effect(
    "takes an investor's websites checked by hand over the ones its pages give",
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
          ).toStrictEqual(Object.entries(pages));
          expect(yield* websitesFor("Another Investor", pages)).toStrictEqual(
            Object.keys(pages).map((key) => [key, key])
          );
        }
      })
  );
});
