import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Fiber, Layer } from "effect";
import { HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { backfillWorkday, workday } from "../src/ats/workday.ts";
import { Reading } from "../src/board.ts";
import { openBoards } from "../src/last-read.ts";
import { Store } from "../src/store.ts";
import { memory, refuse, web } from "./support.ts";

const HOST = "acme.wd108.myworkdayjobs.com";
const BOARD = `${HOST}/US_Careers`;
const API = `https://${HOST}/wday/cxs/acme/US_Careers`;
const job = (i: number) => ({
  externalPath: `/job/New-York/Engineer_R${i}`,
  title: "Engineer",
});
const detail = (jobReqId?: string) =>
  Response.json({
    jobPostingInfo: {
      jobDescription: "<p>Build tools</p>",
      jobReqId,
      startDate: "2026-11-12",
      remoteType: "Hybrid",
      country: { alpha2Code: "US" },
      location: "New York",
      additionalLocations: ["London", "New York"],
    },
  });
const nowhere = () =>
  Response.json({
    jobPostingInfo: { jobDescription: "<p>Build</p>", location: "York" },
  });
const boardWith = (
  count: number,
  answer: (path: string) => Response = () => detail()
) =>
  web(({ url, body }) => {
    if (url === `${API}/jobs`) {
      const offset = Number(/"offset":(\d+)/u.exec(body)?.[1]);
      return Response.json({
        total: offset === 0 ? count : 0,
        jobPostings: Array.from(
          { length: Math.min(20, count - offset) },
          (_, i) => job(i + offset)
        ),
      });
    }
    return answer(url.slice(API.length));
  });

describe("Workday", () => {
  it.effect(
    "uses the tenant ID from Chegg's Workday site for search",
    Effect.fnUntraced(function* chegg() {
      const host = "osv-chegg.wd5.myworkdayjobs.com";
      const client = web(({ method }) =>
        method === "POST"
          ? Response.json({ total: 1, jobPostings: [job(1)] })
          : detail("JR1234")
      );
      const board = `${host}/Chegg`;
      const jobs = yield* backfillWorkday(board).pipe(
        Effect.provide([client.layer, memory().layer])
      );
      expect(client.asked[0]?.url).toBe(
        `https://${host}/wday/cxs/osv_chegg/Chegg/jobs`
      );
      expect(jobs[0]?.url).toBe(`https://${board}${job(1).externalPath}`);
      expect(jobs[0]?.requisition).toBe("JR1234");
    })
  );
  it("keeps tenant, shard and site across locales and ignores application infrastructure", () => {
    expect(
      workday.find(`https://${HOST}/en-US/US_Careers/job/Here/Role_1
   https://${BOARD} https://wd5.myworkdaysite.com/en-US/recruiting/acme/Student-jobs
   https://${HOST}/wday/cxs/acme/US_Careers/jobs https://${HOST}/en-US/
   https://${HOST}.example.org/Bad`)
    ).toStrictEqual([
      BOARD,
      "wd5.myworkdaysite.com/recruiting/acme/Student-jobs",
    ]);
  });
  it.effect(
    "a localized External link and the shared board use one canonical detail cache",
    Effect.fnUntraced(function* shared() {
      const store = memory();
      const board = "wd5.myworkdaysite.com/recruiting/acme/External";
      const api = "https://wd5.myworkdaysite.com/wday/cxs/acme/External";
      const listed = {
        ...job(0),
        externalPath: "/job/New-York/Engineer_R3406-26-1",
      };
      let bulletFields: string[] = [];
      const site = web(({ method }) =>
        method === "POST"
          ? Response.json({
              total: 1,
              jobPostings: [{ ...listed, bulletFields }],
            })
          : detail()
      );
      const jobs = yield* backfillWorkday(
        "https://wd5.myworkdaysite.com/en-US/recruiting/acme/External/"
      ).pipe(Effect.provide([site.layer, store.layer]));
      expect(jobs[0]?.url).toBe(`https://${board}${listed.externalPath}`);
      bulletFields = ["Full Time", "R3406-26"];
      const cached = yield* workday
        .postings(board)
        .pipe(Effect.provide([site.layer, store.layer]));
      expect(cached[0]?.requisition).toBe("R3406-26");
      expect(site.asked.map(({ url }) => url)).toStrictEqual([
        `${api}/jobs`,
        api + listed.externalPath,
        `${api}/jobs`,
      ]);
    })
  );
  it.effect(
    "finishes a large first import in one run, saving each batch and rechecking the listing once, as a sync or a backfill",
    Effect.fnUntraced(function* batches() {
      for (const read of [workday.postings, backfillWorkday]) {
        const store = memory();
        const site = boardWith(230);
        const jobs = yield* read(BOARD).pipe(
          Effect.provide([site.layer, store.layer])
        );
        expect(jobs).toHaveLength(230);
        expect(store.written).toHaveLength(3);
        expect(
          ["POST", "GET"].map(
            (sent) => site.asked.filter(({ method }) => method === sent).length
          )
        ).toStrictEqual([24, 230]);
      }
    })
  );
  it.effect(
    "a refused local backfill cannot pass on the strength of an old board",
    Effect.fnUntraced(function* stale() {
      const store = memory();
      yield* workday
        .postings(BOARD)
        .pipe(Effect.provide([store.layer, boardWith(1).layer]));
      const outage = boardWith(2, () => refuse(429));
      const error = yield* backfillWorkday(BOARD).pipe(
        Effect.flip,
        Effect.provide([outage.layer, store.layer])
      );
      expect(error.status).toBe(429);
    })
  );
  it.effect(
    "keeps the detail queue after throttling and checks the full board before publishing",
    Effect.fnUntraced(function* throttled() {
      const store = memory();
      const first = boardWith(210, (path) =>
        path === job(5).externalPath ? refuse(429) : detail()
      );
      yield* backfillWorkday(BOARD).pipe(
        Effect.flip,
        Effect.provide([first.layer, store.layer])
      );
      const again = boardWith(210, (path) =>
        path === job(189).externalPath ? refuse(429) : detail()
      );
      yield* backfillWorkday(BOARD).pipe(
        Effect.flip,
        Effect.provide([again.layer, store.layer])
      );
      expect(again.asked[0]?.url).toBe(API + job(5).externalPath);
      expect(again.asked.every(({ method }) => method === "GET")).toBe(true);
      const resumed = boardWith(207, (path) =>
        path === job(207).externalPath ? refuse(404) : detail()
      );
      const jobs = yield* backfillWorkday(BOARD).pipe(
        Effect.provide([resumed.layer, store.layer])
      );
      expect(jobs).toHaveLength(207);
      expect(resumed.asked[0]?.url).toBe(API + job(189).externalPath);
      expect(
        resumed.asked.filter(({ method }) => method === "POST")
      ).toHaveLength(11);
    })
  );
  it.effect(
    "drops a confirmed blank description without rereading it or losing other jobs",
    Effect.fnUntraced(function* blank() {
      const store = memory();
      const first = boardWith(3, (path) =>
        path === job(1).externalPath
          ? Response.json({ jobPostingInfo: { jobDescription: " " } })
          : detail()
      );
      const jobs = yield* backfillWorkday(BOARD).pipe(
        Effect.provide([first.layer, store.layer])
      );
      expect(jobs.map(({ id }) => id)).toStrictEqual([
        job(0).externalPath,
        job(2).externalPath,
      ]);
      const next = boardWith(3);
      const refreshed = yield* workday
        .postings(BOARD)
        .pipe(Effect.provide([next.layer, store.layer]));
      expect(refreshed).toEqual(jobs);
      expect(next.asked).toHaveLength(1);
      const outage = boardWith(4, () => refuse(503));
      expect(
        yield* workday
          .postings(BOARD)
          .pipe(Effect.provide([outage.layer, store.layer]))
      ).toEqual(jobs);
    })
  );
  it.effect.prop(
    "uses only the first total, drops closed jobs and asks for each detail once",
    { first: between(0, 44), second: between(0, 44) },
    Effect.fnUntraced(function* changed({ first, second }) {
      const store = memory();
      for (const [count, previous] of [
        [first, 0],
        [second, first],
      ] as const) {
        const site = boardWith(count);
        const jobs = yield* workday
          .postings(BOARD)
          .pipe(Effect.provide([site.layer, store.layer]));
        expect(jobs.map((x) => x.id)).toStrictEqual(
          Array.from({ length: count }, (_, i) => job(i).externalPath)
        );
        expect(site.asked).toHaveLength(
          Math.max(1, Math.ceil(count / 20)) + Math.max(0, count - previous)
        );
      }
    }),
    { arbitrary: { runs: 16 } }
  );
  it.effect(
    "has twelve minutes, then shows its last complete board and keeps the details each late read finished",
    Effect.fnUntraced(function* late() {
      const unhurried = Layer.effect(
        Store,
        Effect.map(Store, (store) =>
          Store.of({
            ...store,
            write: (file, value) =>
              Effect.delay(store.write(file, value), "1 second"),
          })
        )
      ).pipe(Layer.provide(memory().layer));
      const kept = yield* Layer.build(unhurried);
      const sync = Effect.fnUntraced(function* sync(
        count: number,
        unanswered: readonly number[] = []
      ) {
        const site = boardWith(count);
        const silent = new Set(
          unanswered.map((i) => API + job(i).externalPath)
        );
        const reading = yield* Effect.gen(function* read() {
          const boards = yield* openBoards(20_000);
          const jobs = yield* boards.read("Acme", {
            ats: "workday",
            board: BOARD,
          });
          yield* boards.save;
          return jobs;
        }).pipe(
          Effect.provideService(
            HttpClient.HttpClient,
            HttpClient.transform(site.client, (response, request) =>
              silent.has(request.url) ? Effect.never : response
            )
          ),
          Effect.provide(Reading.layer),
          Effect.provideContext(kept),
          Effect.forkChild
        );
        yield* TestClock.adjust("719 seconds");
        const inTime = reading.pollUnsafe() !== undefined;
        yield* TestClock.adjust("10 seconds");
        return {
          details: site.asked
            .filter(({ method }) => method === "GET")
            .map(({ url }) => url.slice(API.length)),
          inTime,
          jobs: yield* Fiber.join(reading),
        };
      });
      const { inTime, jobs: published } = yield* sync(1);
      expect(inTime).toBe(true);
      for (const unanswered of [[4, 5], [5]]) {
        expect(yield* sync(6, unanswered)).toMatchObject({
          inTime: false,
          jobs: published,
        });
      }
      const resumed = yield* sync(6);
      expect(resumed.jobs).toHaveLength(6);
      expect(resumed.details).toEqual([job(5).externalPath]);
    })
  );
  it.effect(
    "reads a saved posting again once when it was saved without its country, though its job names none",
    Effect.fnUntraced(function* countries() {
      const store = memory();
      const read = (site: ReturnType<typeof web>) =>
        workday.postings(BOARD).pipe(Effect.provide([site.layer, store.layer]));
      yield* read(boardWith(2, nowhere));
      const again = boardWith(2);
      yield* read(again);
      expect(again.asked.every(({ method }) => method === "POST")).toBe(true);
      for (const [file, saved] of store.files) {
        store.files.set(file, saved.replaceAll(/,"country":"[^"]*"/gu, ""));
      }
      const healed = boardWith(2);
      const jobs = yield* read(healed);
      expect(
        healed.asked.filter(({ method }) => method === "GET")
      ).toHaveLength(2);
      expect(jobs.map(({ locations }) => locations[0]?.country)).toStrictEqual([
        "US",
        "US",
      ]);
    })
  );
  it.effect(
    "resumes interrupted reads and only serves complete boards",
    Effect.fnUntraced(function* resume() {
      const store = memory();
      const read = (site: ReturnType<typeof web>) =>
        workday.postings(BOARD).pipe(Effect.provide([site.layer, store.layer]));
      const interrupted = boardWith(3, (path) =>
        path === job(1).externalPath ? refuse(429) : detail()
      );
      expect((yield* Effect.flip(read(interrupted))).status).toBe(429);
      expect(interrupted.asked).toHaveLength(4);
      const remaining = boardWith(3);
      const all = yield* read(remaining);
      expect(remaining.asked.slice(1).map((x) => x.url)).toStrictEqual([
        API + job(1).externalPath,
      ]);
      expect(all[0]).toMatchObject({
        description: "<p>Build tools</p>",
        locations: [{ country: "US", name: "New York" }, { name: "London" }],
        workplace: "hybrid",
        postedAt: "2026-11-12",
        url: `https://${BOARD}${job(0).externalPath}`,
      });
      expect(yield* read(boardWith(4, () => refuse(503)))).toEqual(all);
      expect((yield* Effect.flip(read(web(() => refuse(404))))).status).toBe(
        404
      );
    })
  );
});
