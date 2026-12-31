import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Exit, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Reading, boardSearch, isDue, readBoard } from "../src/board.ts";
import type { Company } from "../src/companies.ts";
import { sourceFailure } from "../src/http.ts";
import { UNSEARCHED } from "../src/records.ts";
import type { Finding } from "../src/records.ts";
import { ConsiderBoards } from "../src/vc/consider.ts";
import {
  CONSIDER,
  memory,
  refuse,
  serving,
  signedIn,
  slow,
  stuck,
  web,
} from "./support.ts";

const TODAY = 20_000;

const acme: Company = {
  about: { by: "", rank: 0, text: "" },
  consider: [],
  domain: "acme.com",
  hints: [],
  investors: [],
  name: "Acme",
  names: ["Acme"],
  status: null,
};

const lever = (board: string) =>
  `https://api.lever.co/v0/postings/${board}?mode=json`;

const ROLE = {
  hostedUrl: "https://jobs.lever.co/acme/1",
  id: "1",
  text: "Engineer",
};

const recorded = (fields: Partial<Finding> = {}): Finding => ({
  ...UNSEARCHED,
  ...fields,
});

const onLever = (board: string) => ({ ats: "lever" as const, board });
const onYc = { ats: "yc" as const, board: "acme" };
const YC_JOBS = "https://www.workatastartup.com/companies/acme";

const ycListing = (jobs: readonly object[]) => {
  const data = JSON.stringify({ props: { company: { jobs } } });
  return new Response(
    `<div data-page="${data.replaceAll('"', "&quot;")}"></div>`
  );
};

const onYcAnd = (ycJobs: readonly object[], board: string) =>
  web(({ url }) => {
    if (url === YC_JOBS) {
      return ycListing(ycJobs);
    }
    return url === lever(board) ? Response.json([]) : refuse(404);
  });

const onYcToo = (company: Company) => ({
  ...company,
  hints: [...company.hints, YC_JOBS],
});

const hinted = (...boards: string[]) => ({
  ...acme,
  hints: boards.map((board) => `https://jobs.lever.co/${board}/1`),
});

const onSite = (board: string, roles: readonly object[]) =>
  web(({ url }) => {
    if (url === "https://acme.com/") {
      return new Response(`https://jobs.lever.co/${board}/1`);
    }
    return url === lever(board) ? Response.json(roles) : refuse(404);
  });

const withSite = (site: ReturnType<typeof web>) =>
  Effect.provide([site.layer, memory().layer, ConsiderBoards.layer]);

const find = (
  site: ReturnType<typeof web>,
  previous: Finding = UNSEARCHED,
  company = acme,
  today = TODAY
) =>
  boardSearch(today).pipe(
    Effect.flatMap((boards) => boards.find(company, previous)),
    withSite(site)
  );

const ycBoardOf = (jobs: readonly object[], company = onYcToo(acme)) =>
  find(onYcAnd(jobs, "acme-quiet"), undefined, company).pipe(
    Effect.map(({ board }) => board)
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
    expect(isDue(null, TODAY, "acme.com")).toBe(true);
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
        const site = slow(() => Response.json([ROLE]));
        const boards = yield* Effect.forEach(
          Array.from({ length: 40 }, (_, at) => onLever(`acme-${at}`)),
          readBoard,
          { concurrency: "unbounded" }
        ).pipe(
          Effect.provide([site.layer, memory().layer, Reading.layer]),
          Effect.forkChild
        );
        yield* TestClock.adjust("1 minute");
        expect(yield* Fiber.join(boards)).toHaveLength(40);
        expect(site.atOnce.most).toBe(16);
      })
  );

  it.effect(
    "gives up on boards that never finish, even when they cannot be stopped, and reads those waiting behind them",
    () =>
      Effect.gen(function* late() {
        const site = stuck(
          (url) => url.includes("/stuck-"),
          () => Response.json([ROLE])
        );
        const boards = yield* Effect.forEach(
          Array.from({ length: 20 }, (_, at) =>
            onLever(`${at < 16 ? "stuck" : "good"}-${at}`)
          ),
          (ref) =>
            readBoard(ref).pipe(
              Effect.map((jobs) => jobs.length),
              Effect.catch((error) => Effect.succeed(sourceFailure(error)))
            ),
          { concurrency: "unbounded" }
        ).pipe(
          Effect.provide([site.layer, memory().layer, Reading.layer]),
          Effect.forkChild
        );
        yield* TestClock.adjust("95 seconds");
        expect(yield* Fiber.join(boards)).toStrictEqual([
          ...Array.from({ length: 16 }, () => "was not read within 90 seconds"),
          ...Array.from({ length: 4 }, () => 1),
        ]);
      })
  );
});

describe("findBoard", () => {
  it.effect("keeps checking other systems when one fills its queue", () => {
    const site = slow(() => Response.json([ROLE]));
    return Effect.gen(function* independent() {
      const boards = yield* boardSearch(TODAY);
      const refs = [
        ...Array.from({ length: 20 }, (_, index) => onLever(String(index))),
        { ats: "greenhouse", board: "acme" } as const,
      ];
      const reads = yield* Effect.forEach(
        refs,
        (board) => boards.prepare(acme, recorded({ board })),
        { concurrency: "unbounded" }
      ).pipe(Effect.forkChild);
      yield* TestClock.adjust("2 seconds");
      yield* Fiber.join(reads);
      expect(site.atOnce.most).toBe(17);
    }).pipe(Effect.provide([site.layer, memory().layer]));
  });

  it.effect(
    "checks listing titles without fetching details, even on numbered boards",
    Effect.fnUntraced(function* titles() {
      const workable = "https://apply.workable.com/api/v1/widget/accounts/123";
      const greenhouse = "https://boards-api.greenhouse.io/v1/boards/acme/jobs";
      const site = serving({
        [workable]: { jobs: [{ title: "Join our talent pool" }] },
        [greenhouse]: { jobs: [{ title: "Engineer" }] },
      });
      const previous = recorded({
        board: { ats: "workable", board: "123" },
        searched: 1,
      });
      const company = { ...acme, hints: ["https://boards.greenhouse.io/acme"] };
      expect((yield* find(site, previous, company)).board).toStrictEqual({
        ats: "greenhouse",
        board: "acme",
      });
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        workable,
        greenhouse,
      ]);
    })
  );

  it.effect(
    "confirms a Workday board without reading the remaining pages or any details",
    Effect.fnUntraced(function* probe() {
      const board = "acme.wd5.myworkdayjobs.com/Careers";
      const site = web(() =>
        Response.json({
          total: 31,
          jobPostings: [{ title: "Engineer", externalPath: "/job/Engineer_1" }],
        })
      );
      const found = yield* find(site, UNSEARCHED, {
        ...acme,
        hints: [`https://${board}`],
      });
      expect(found.board).toEqual({ ats: "workday", board });
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        "https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/Careers/jobs",
      ]);
    })
  );
  it.effect(
    "keeps the board it recorded while that board answers, until its day if it lists no jobs",
    () =>
      Effect.gen(function* kept() {
        const site = web(({ url }) => {
          const answers: Record<string, Response> = {
            [lever("down")]: refuse(500),
            [lever("hiring")]: Response.json([ROLE]),
            [lever("pooling")]: Response.json([
              { ...ROLE, text: "Join our talent pool" },
            ]),
            [lever("quiet")]: Response.json([]),
          };
          return answers[url] ?? refuse(404);
        });
        for (const board of ["quiet", "pooling", "down"]) {
          const known = recorded({ board: onLever(board), searched: TODAY });
          expect(yield* find(site, known)).toStrictEqual(known);
        }
        for (const board of ["quiet", "pooling"]) {
          const due = recorded({ board: onLever(board), searched: 1 });
          expect(yield* find(site, due, hinted("hiring"))).toStrictEqual({
            ...recorded({ board: onLever("hiring") }),
            searched: TODAY,
          });
          expect(yield* find(site, due)).toStrictEqual({
            ...due,
            searched: TODAY,
          });
        }
      })
  );

  it.effect(
    "searches again at once when the board it recorded is gone, and forgets it was guessed",
    () =>
      Effect.gen(function* moved() {
        const site = serving({ [lever("acme")]: [ROLE] });
        const gone = recorded({ board: onLever("old"), guessed: true });
        expect(yield* find(site, gone, hinted("acme"))).toStrictEqual({
          ...recorded({ board: onLever("acme") }),
          searched: TODAY,
        });
        expect(yield* find(site, gone)).toStrictEqual(
          recorded({ searched: TODAY })
        );
      })
  );

  it.effect("asks nobody before its day of the fortnight", () =>
    Effect.gen(function* waiting() {
      const site = serving({});
      const known = recorded({ searched: TODAY });
      expect(yield* find(site, known)).toStrictEqual(
        recorded({ searched: TODAY })
      );
      expect(site.asked).toStrictEqual([]);
    })
  );

  it.effect("reuses an early scan until the company is sold or renamed", () => {
    const site = onSite("buyer", [ROLE]);
    return Effect.gen(function* refreshed() {
      const boards = yield* boardSearch(TODAY);
      yield* boards.prepare(acme, UNSEARCHED);
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        "https://acme.com/",
        lever("buyer"),
      ]);
      const lookup = (company: Company) =>
        boards.find(company, UNSEARCHED).pipe(Effect.map(({ board }) => board));
      expect(yield* lookup(acme)).toStrictEqual(onLever("buyer"));
      expect(site.asked).toHaveLength(2);
      const sold = { ...acme, status: "acquired" } as const;
      expect(yield* lookup(sold)).toBeNull();
      expect(yield* lookup({ ...sold, name: "Buyer" })).toStrictEqual(
        onLever("buyer")
      );
    }).pipe(withSite(site));
  });

  it.effect(
    "checks the same quiet board once across its record, hints and careers page",
    Effect.fnUntraced(function* once() {
      const site = onSite("acme", []);
      const previous = recorded({ board: onLever("acme"), searched: 1 });
      expect(yield* find(site, previous, hinted("acme"))).toStrictEqual({
        ...previous,
        searched: TODAY,
      });
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        lever("acme"),
        "https://acme.com/",
      ]);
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
        ).toStrictEqual({
          ...recorded({ board: onLever("acme") }),
          searched: TODAY,
        });
        expect(
          yield* find(site, undefined, hinted("acme-old", "acme-quiet"))
        ).toStrictEqual({
          ...recorded({ board: onLever("acme-quiet") }),
          searched: TODAY,
        });
      })
  );

  it.effect(
    "reads the company's own site when every board its investors name is gone",
    () =>
      Effect.gen(function* past() {
        const site = onSite("acme", [ROLE]);
        const found = yield* find(site, undefined, hinted("acme-old"));
        expect(found).toStrictEqual({
          ...recorded({ board: onLever("acme") }),
          searched: TODAY,
        });
      })
  );

  it.effect(
    "waits for its day of the fortnight when the board it has just found is not served",
    () =>
      Effect.gen(function* unserved() {
        const found = yield* find(serving({}), undefined, hinted("acme"));
        expect(found).toStrictEqual(recorded({ searched: TODAY }));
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
        expect(searched.board).toStrictEqual(onLever("acme"));

        site.asked.length = 0;
        yield* find(site, searched, listed);
        expect(site.asked.map(({ url }) => url)).toStrictEqual([lever("acme")]);
      })
  );

  it.effect(
    "falls back to YC's jobs only when the company has no board of its own, and YC lists jobs",
    () =>
      Effect.gen(function* backup() {
        const job = { id: 1, title: "Engineer" };
        expect(
          yield* ycBoardOf([job], onYcToo(hinted("acme-quiet")))
        ).toStrictEqual(onLever("acme-quiet"));
        expect(yield* ycBoardOf([job])).toStrictEqual(onYc);
        expect(yield* ycBoardOf([])).toBeNull();
      })
  );

  it.effect(
    "keeps YC's jobs only until the company's day, then searches for its own board",
    () =>
      Effect.gen(function* again() {
        const site = web(({ url }) => {
          if (url === YC_JOBS) {
            return ycListing([]);
          }
          return url === lever("acme") ? Response.json([ROLE]) : refuse(404);
        });
        const known = recorded({ board: onYc, searched: TODAY });
        const company = onYcToo(hinted("acme"));
        expect(yield* find(site, known, company)).toStrictEqual(known);

        const due = looksAgain(acme.domain, TODAY);
        expect(yield* find(site, known, company, due)).toStrictEqual(
          recorded({ board: onLever("acme"), searched: due })
        );
      })
  );

  it.effect("records the day it searched and found no board", () =>
    Effect.gen(function* nothing() {
      const found = yield* find(serving({}), recorded({ searched: 1 }));
      expect(found).toStrictEqual(recorded({ searched: TODAY }));
    })
  );

  it.effect(
    "fails when the search itself failed, so discovery searches again next run",
    () =>
      Effect.gen(function* failed() {
        const exit = yield* Effect.exit(
          find(
            web(() => refuse(500)),
            recorded({ searched: 1 })
          )
        );
        expect(Exit.isFailure(exit)).toBe(true);
      })
  );
});

it.effect("rechecks a buyer's live board immediately after a sale", () =>
  Effect.gen(function* sold() {
    const site = web(({ url }) =>
      url === lever("buyer") ? Response.json([ROLE]) : refuse(404)
    );
    const previous = recorded({ board: onLever("buyer"), searched: TODAY });
    const result = yield* find(site, previous, { ...acme, status: "acquired" });
    expect(result.board).toBeNull();
  })
);
