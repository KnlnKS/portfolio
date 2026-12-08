import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { Guessing } from "../src/ats/detect.ts";
import { isSettled, liveBoard } from "../src/board.ts";
import type { Detected } from "../src/board.ts";
import type { Company } from "../src/companies.ts";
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
  slug: "acme",
  status: null,
};

const lever = (board: string) =>
  `https://api.lever.co/v0/postings/${board}?mode=json`;

const ROLE = {
  hostedUrl: "https://jobs.lever.co/acme/1",
  id: "1",
  text: "Engineer",
};

const found = (...boards: string[]): Detected => ({
  boards: boards.map((board) => ({ ats: "lever", board })),
  day: TODAY - 30,
  guessed: false,
});

const live = (
  site: ReturnType<typeof web>,
  remembered: Detected | undefined,
  company = acme
) =>
  liveBoard(company, remembered, TODAY).pipe(
    Effect.provide([
      site.layer,
      memory().layer,
      Guessing.layer,
      ConsiderSessions.layer,
    ])
  );

describe("isSettled", () => {
  it("never looks again while it knows a board", () => {
    expect(isSettled(found("acme"), TODAY + 1000)).toBe(true);
  });

  it("looks again two weeks after finding nothing", () => {
    expect(isSettled(undefined, TODAY)).toBe(false);
    expect(isSettled(found(), TODAY - 30 + 13)).toBe(true);
    expect(isSettled(found(), TODAY - 30 + 14)).toBe(false);
  });
});

describe("liveBoard", () => {
  it.effect("asks nobody about a company that has closed", () =>
    Effect.gen(function* closed() {
      const site = serving({ [lever("acme")]: [ROLE] });
      const board = yield* live(site, found("acme"), {
        ...acme,
        status: "acquired",
      });
      expect(board.ref).toBeUndefined();
      expect(site.asked).toStrictEqual([]);
    })
  );

  it.effect("reads the board it remembered", () =>
    Effect.gen(function* remembered() {
      const site = serving({ [lever("acme")]: [ROLE] });
      const board = yield* live(site, found("acme"));
      expect(board.ref).toStrictEqual({ ats: "lever", board: "acme" });
      expect(board.postings.map(({ title }) => title)).toStrictEqual([
        "Engineer",
      ]);
      expect(board.detected).toStrictEqual(found("acme"));
      expect(site.asked.map(({ url }) => url)).toStrictEqual([lever("acme")]);
    })
  );

  it.effect("forgets a board that is gone and reads the next", () =>
    Effect.gen(function* moved() {
      const site = serving({ [lever("acme")]: [ROLE] });
      const board = yield* live(site, found("old", "acme"));
      expect(board.ref?.board).toBe("acme");
      expect(board.detected).toStrictEqual(found("acme"));
    })
  );

  it.effect("looks for a new board next run once every board is gone", () =>
    Effect.gen(function* gone() {
      const board = yield* live(serving({}), found("old", "older"));
      expect(board).toStrictEqual({
        detected: { boards: [], day: 0, guessed: false },
        postings: [],
        ref: undefined,
      });
    })
  );

  it.effect("keeps a board that is failing or has nothing open", () =>
    Effect.gen(function* kept() {
      const site = web(({ url }) =>
        url === lever("down") ? refuse(500) : Response.json([])
      );
      const board = yield* live(site, found("down", "quiet"));
      expect(board).toStrictEqual({
        detected: found("down", "quiet"),
        postings: [],
        ref: undefined,
      });
    })
  );

  it.effect("trusts a pinned board over the one it remembered", () =>
    Effect.gen(function* pinned() {
      const site = serving({});
      yield* live(site, found("old"), { ...acme, domain: "reddit.com" });
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        expect.stringContaining("greenhouse.io/v1/boards/reddit/"),
      ]);
    })
  );

  it.effect("finds a board in the investor's hints when it knows none", () =>
    Effect.gen(function* hinted() {
      const site = serving({ [lever("acme")]: [ROLE] });
      const board = yield* live(site, undefined, {
        ...acme,
        hints: ["https://jobs.lever.co/acme/1"],
      });
      expect(board.ref?.board).toBe("acme");
      expect(board.detected).toStrictEqual({
        boards: [{ ats: "lever", board: "acme" }],
        day: TODAY,
        guessed: false,
      });
    })
  );

  it.effect(
    "asks the investor's job board for hints only when it searches",
    () =>
      Effect.gen(function* hinted() {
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

        const searched = yield* live(site, undefined, listed);
        expect(searched.ref).toStrictEqual({ ats: "lever", board: "acme" });

        site.asked.length = 0;
        yield* live(site, searched.detected, listed);
        expect(site.asked.map(({ url }) => url)).toStrictEqual([lever("acme")]);
      })
  );

  it.effect("remembers the day it searched and found no board", () =>
    Effect.gen(function* nothing() {
      const board = yield* live(serving({}), found());
      expect(board.detected).toStrictEqual({
        boards: [],
        day: TODAY,
        guessed: true,
      });
    })
  );

  it.effect("searches again next run when the search itself failed", () =>
    Effect.gen(function* failed() {
      const board = yield* live(
        web(() => refuse(500)),
        found()
      );
      expect(board.detected).toStrictEqual({
        boards: [],
        day: 0,
        guessed: false,
      });
    })
  );
});
