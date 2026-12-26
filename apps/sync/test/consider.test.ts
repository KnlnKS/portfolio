import { describe, expect, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { ConsiderBoards, consider, considerHints } from "../src/vc/consider.ts";
import { CONSIDER, refuse, signedIn, slow, web } from "./support.ts";

const listedAt = (company: string) => ({
  board: "firm",
  company,
  origin: CONSIDER,
});

describe("consider", () => {
  it.effect(
    "signs its search and notes where each company's jobs are listed, leaving out those of a fund the firm shares its board with",
    () =>
      Effect.gen(function* board() {
        const site = signedIn(() =>
          Response.json({
            companies: [
              {
                domain: "acme.com",
                id: "Acme Inc",
                investorSlugs: ["firm"],
                name: "Acme",
              },
              {
                id: "Buyout",
                investorSlugs: ["firm", "firm-pe"],
                name: "Buyout",
              },
              { id: "Stealth", name: "Stealth" },
            ],
          })
        );

        const companies = yield* consider(CONSIDER, "firm", ["firm-pe"]).pipe(
          Effect.provide([site.layer, ConsiderBoards.layer])
        );

        expect(companies).toStrictEqual([
          {
            consider: listedAt("Acme Inc"),
            copy: "consider",
            description: undefined,
            name: "Acme",
            website: "acme.com",
          },
          {
            consider: listedAt("Stealth"),
            copy: "consider",
            description: undefined,
            name: "Stealth",
            website: undefined,
          },
        ]);
        expect(
          site.asked.map(({ url }) => url.split("/").at(-1))
        ).toStrictEqual(["companies", "search-companies"]);
        expect(site.asked[1]?.headers).toMatchObject({
          cookie: "session=abc",
          "x-csrf-token": "t0k3n",
        });
      })
  );

  it.effect(
    "asks for eight things at once, however many firms' boards are read",
    () =>
      Effect.gen(function* burst() {
        const site = slow(
          () => new Response('{"csrfToken":"t0k3n","companies":[]}')
        );
        const boards = yield* Effect.all(
          Array.from({ length: 13 }, (_, firm) =>
            consider(`https://jobs.firm${firm}.vc`, "firm")
          ),
          { concurrency: "unbounded" }
        ).pipe(
          Effect.provide([site.layer, ConsiderBoards.layer]),
          Effect.forkChild
        );
        yield* TestClock.adjust("1 minute");
        expect(yield* Fiber.join(boards)).toHaveLength(13);
        expect(site.atOnce.most).toBe(8);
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
      ]).pipe(Effect.provide([site.layer, ConsiderBoards.layer]));

      expect(found).toStrictEqual([
        "https://jobs.lever.co/acme/1",
        "https://jobs.lever.co/acme/1",
      ]);
      expect(
        site.asked.map(({ body, url }) => [url.split("/").at(-1), body])
      ).toStrictEqual([
        ["companies", ""],
        ...["Acme", "Orbit"].map((company) => [
          "search-jobs",
          JSON.stringify({
            board: { id: "firm", isParent: true },
            meta: { size: 5 },
            query: { companies: [company] },
          }),
        ]),
      ]);
    })
  );

  it.effect("gives no hints from a board that refuses it, asking it once", () =>
    Effect.gen(function* refused() {
      const site = web(() => refuse(403));

      const found = yield* considerHints([
        listedAt("Acme"),
        listedAt("Orbit"),
      ]).pipe(Effect.provide([site.layer, ConsiderBoards.layer]));

      expect(found).toStrictEqual([]);
      expect(site.asked).toHaveLength(1);
    })
  );
});
