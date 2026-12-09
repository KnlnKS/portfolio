import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Fiber, Layer, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock } from "effect/testing";

import { Reading, findBoard, isDue, readBoard } from "../src/board.ts";
import type { Company } from "../src/companies.ts";
import type { CompanyRecord } from "../src/records.ts";
import { ConsiderSessions } from "../src/vc/consider.ts";
import { CONSIDER, memory, refuse, serving, signedIn, web } from "./support.ts";

const TODAY = 20_000;

const acme: Company = {
  consider: [],
  description: "",
  domain: "acme.com",
  hints: [],
  investors: [],
  name: "Acme",
  status: null,
};

const lever = (board: string) =>
  `https://api.lever.co/v0/postings/${board}?mode=json`;

const ROLE = {
  hostedUrl: "https://jobs.lever.co/acme/1",
  id: "1",
  text: "Engineer",
};

const recorded = (fields: Partial<CompanyRecord> = {}): CompanyRecord => ({
  investors: ["firm"],
  name: "Acme",
  ...fields,
});

const onLever = (board: string) => ({ ats: "lever" as const, board });

const hinted = (...boards: string[]) => ({
  ...acme,
  hints: boards.map((board) => `https://jobs.lever.co/${board}/1`),
});

const find = (
  site: ReturnType<typeof web>,
  known: CompanyRecord | undefined,
  company = acme
) =>
  findBoard(company, known, TODAY).pipe(
    Effect.provide([
      site.layer,
      memory().layer,
      Reading.layer,
      ConsiderSessions.layer,
    ])
  );

const looksAgain = (domain: string, searched: number) => {
  let day = searched;
  while (!isDue(searched, day, domain)) {
    day += 1;
  }
  return day;
};

describe("isDue", () => {
  it("searches a company it never searched", () => {
    expect(isDue(undefined, TODAY, "acme.com")).toBe(true);
  });

  it.prop(
    "looks again within two weeks of finding nothing, then every two weeks",
    { domain: Schema.String, searched: between(1, 30_000) },
    ({ domain, searched }) => {
      const again = looksAgain(domain, searched);
      expect(again - searched).toBeGreaterThanOrEqual(1);
      expect(again - searched).toBeLessThanOrEqual(14);
      expect(looksAgain(domain, again) - again).toBe(14);
    }
  );

  it("spreads the companies it searched for in one day over the two weeks after", () => {
    const waits = Array.from(
      { length: 200 },
      (_, at) => looksAgain(`company-${at}.com`, TODAY) - TODAY
    );
    expect(new Set(waits).size).toBe(14);
  });
});

describe("readBoard", () => {
  it.effect(
    "reads sixteen boards at once, however many companies are in flight",
    () =>
      Effect.gen(function* bounded() {
        let reading = 0;
        let most = 0;
        const slow = HttpClient.make((request) =>
          Effect.gen(function* answer() {
            reading += 1;
            most = Math.max(most, reading);
            yield* Effect.sleep("1 second");
            reading -= 1;
            return HttpClientResponse.fromWeb(request, Response.json([ROLE]));
          })
        );
        const boards = yield* Effect.forEach(
          Array.from({ length: 40 }, (_, at) => onLever(`acme-${at}`)),
          readBoard,
          { concurrency: "unbounded" }
        ).pipe(
          Effect.provide([
            Layer.succeed(HttpClient.HttpClient, slow),
            memory().layer,
            Reading.layer,
          ]),
          Effect.forkChild
        );
        yield* TestClock.adjust("1 minute");
        expect(yield* Fiber.join(boards)).toHaveLength(40);
        expect(most).toBe(16);
      })
  );
});

describe("findBoard", () => {
  it.effect(
    "asks nobody about a company that has closed, or that a person says has",
    () =>
      Effect.gen(function* closed() {
        const site = serving({ [lever("acme")]: [ROLE] });
        const board = onLever("acme");
        const listed = yield* find(site, recorded({ board }), {
          ...acme,
          status: "exited",
        });
        const corrected = yield* find(
          site,
          recorded({ board, override: { status: "exited", why: "checked" } })
        );
        expect([listed, corrected]).toStrictEqual([{}, {}]);
        expect(site.asked).toStrictEqual([]);
      })
  );

  it.effect("asks nobody about a company whose board is set by hand", () =>
    Effect.gen(function* pinned() {
      const site = serving({});
      for (const board of [onLever("acme"), null]) {
        const found = yield* find(
          site,
          recorded({ override: { board, why: "checked" } })
        );
        expect(found).toStrictEqual({});
      }
      expect(site.asked).toStrictEqual([]);
    })
  );

  it.effect("keeps the board it recorded while that board answers", () =>
    Effect.gen(function* kept() {
      const site = web(({ url }) =>
        url === lever("down") ? refuse(500) : Response.json([])
      );
      for (const board of ["acme", "down"]) {
        const known = recorded({ board: onLever(board), searched: 1 });
        expect(yield* find(site, known)).toEqual({
          board: onLever(board),
          searched: 1,
        });
      }
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        lever("acme"),
        lever("down"),
      ]);
    })
  );

  it.effect("searches again at once when the board it recorded is gone", () =>
    Effect.gen(function* moved() {
      const site = serving({ [lever("acme")]: [ROLE] });
      const found = yield* find(
        site,
        recorded({ board: onLever("old") }),
        hinted("acme")
      );
      expect(found).toEqual({ board: onLever("acme"), searched: TODAY });
    })
  );

  it.effect("asks nobody before its day of the fortnight", () =>
    Effect.gen(function* waiting() {
      const site = serving({});
      const known = recorded({ searched: TODAY });
      expect(yield* find(site, known)).toEqual({ searched: TODAY });
      expect(site.asked).toStrictEqual([]);
    })
  );

  it.effect(
    "takes the first board found that has jobs, else the first that answers",
    () =>
      Effect.gen(function* chosen() {
        const site = web(({ url }) => {
          if (url === lever("acme")) {
            return Response.json([ROLE]);
          }
          return url === lever("acme-quiet") ? Response.json([]) : refuse(404);
        });
        expect(
          yield* find(site, undefined, hinted("acme-old", "acme-quiet", "acme"))
        ).toEqual({ board: onLever("acme"), searched: TODAY });
        expect(
          yield* find(site, undefined, hinted("acme-old", "acme-quiet"))
        ).toEqual({ board: onLever("acme-quiet"), searched: TODAY });
      })
  );

  it.effect(
    "reads the company's own site when every board its investors name is gone",
    () =>
      Effect.gen(function* past() {
        const site = web(({ url }) => {
          if (url === "https://acme.com/") {
            return new Response("https://jobs.lever.co/acme/1");
          }
          return url === lever("acme") ? Response.json([ROLE]) : refuse(404);
        });
        const found = yield* find(site, undefined, hinted("acme-old"));
        expect(found).toEqual({ board: onLever("acme"), searched: TODAY });
      })
  );

  it.effect(
    "waits for its day of the fortnight when the board it has just found is not served",
    () =>
      Effect.gen(function* unserved() {
        const found = yield* find(serving({}), undefined, hinted("acme"));
        expect(found).toEqual({ searched: TODAY });
      })
  );

  it.effect(
    "asks the investor's job board for hints only when it searches",
    () =>
      Effect.gen(function* fromInvestor() {
        const listed = {
          ...acme,
          consider: [{ board: "firm", company: "Acme", origin: CONSIDER }],
        };
        const site = signedIn((url) => {
          if (url.endsWith("search-jobs")) {
            return Response.json({
              jobs: [{ applyUrl: "https://jobs.lever.co/acme/1" }],
            });
          }
          return url === lever("acme") ? Response.json([ROLE]) : refuse(404);
        });

        const searched = yield* find(site, undefined, listed);
        expect(searched?.board).toStrictEqual(onLever("acme"));

        site.asked.length = 0;
        yield* find(site, recorded(searched ?? {}), listed);
        expect(site.asked.map(({ url }) => url)).toStrictEqual([lever("acme")]);
      })
  );

  it.effect("records the day it searched and found no board", () =>
    Effect.gen(function* nothing() {
      const found = yield* find(serving({}), recorded({ searched: 1 }));
      expect(found).toEqual({ searched: TODAY });
    })
  );

  it.effect("searches again next run when the search itself failed", () =>
    Effect.gen(function* failed() {
      const found = yield* find(
        web(() => refuse(500)),
        recorded({ searched: 1 })
      );
      expect(found).toBeNull();
    })
  );
});
