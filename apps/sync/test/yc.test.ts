import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";

import { yc } from "../src/ats/yc.ts";
import { Reading } from "../src/board.ts";
import { openBoards } from "../src/last-read.ts";
import { memory, refuse, web } from "./support.ts";

const SITE = "https://www.workatastartup.com";
const PROFILE = "https://www.ycombinator.com/companies/acme/jobs";
const AN_HOUR = 60 * 60 * 1000;
const A_DAY = 24 * AN_HOUR;
const HOURS = Array.from(
  { length: 24 },
  (_, hour) => 1000 * A_DAY + hour * AN_HOUR
);

const page = (props: object) =>
  new Response(
    `<div data-page="${JSON.stringify({ props }).replaceAll('"', "&quot;")}"></div>`
  );

const boardAged = (ages: Readonly<Record<number, string>>) =>
  web(({ url }) => {
    if (url === `${SITE}/companies/acme`) {
      const jobs = Object.keys(ages).map((id) => ({
        id: Number(id),
        title: "Engineer",
      }));
      return page({ company: { jobs } });
    }
    return url === PROFILE
      ? page({
          jobPostings: Object.entries(ages).map(([id, createdAt]) => ({
            createdAt,
            id: Number(id),
          })),
        })
      : page({ job: {} });
  });

const readAt = Effect.fnUntraced(function* readAt(
  now: number,
  site: ReturnType<typeof web>,
  store: ReturnType<typeof memory> = memory()
) {
  yield* TestClock.setTime(now);
  const open = yield* Effect.gen(function* oneSync() {
    const boards = yield* openBoards(20_000);
    const jobs = yield* boards.read("Acme", { ats: "yc", board: "acme" });
    yield* boards.save;
    return jobs;
  }).pipe(Effect.provide([site.layer, store.layer, Reading.layer]));
  return {
    asked: site.asked.filter(({ url }) => url === PROFILE).length,
    daysOld: open.map(({ postedAt }) =>
      typeof postedAt === "number" ? (now - postedAt) / A_DAY : null
    ),
  };
});

describe("yc", () => {
  it.effect(
    "asks the company's profile how old its jobs are in one hour of the day",
    Effect.fnUntraced(function* turns() {
      const reads = yield* Effect.forEach(HOURS, (now) =>
        readAt(now, boardAged({ 7: "4 days", 8: "5 months" }))
      );
      const asked = reads.filter((read) => read.asked > 0);
      expect(asked).toHaveLength(1);
      expect(asked[0]?.daysOld[0]).toBe(4);
      expect(reads.filter(({ daysOld }) => daysOld[0] === null)).toHaveLength(
        23
      );
    })
  );

  it.effect(
    "asks for no age once every job is dated, by its age or by when it joined",
    Effect.fnUntraced(function* joins() {
      const store = memory();
      const aged = boardAged({ 7: "4 days" });
      yield* Effect.forEach(HOURS, (now) => readAt(now, aged, store));
      expect(aged.asked.filter(({ url }) => url === PROFILE)).toHaveLength(1);
      const joined = boardAged({ 7: "5 days", 8: "about 2 hours" });
      const reads = yield* Effect.forEach(HOURS, (now) =>
        readAt(now + A_DAY, joined, store)
      );
      expect(reads.every(({ asked }) => asked === 0)).toBe(true);
      expect(reads.at(-1)?.daysOld[1]).toBe(23 / 24);
    })
  );

  it.effect(
    "reads each way YC writes an age, and leaves a job undated when it writes none or does not answer",
    Effect.fnUntraced(function* ages() {
      const written = {
        1: "less than a minute",
        2: "30 minutes",
        3: "1 day",
        4: "about 1 month",
        5: "almost 2 years",
        6: "over 3 years",
        7: "recently",
      };
      const reads = yield* Effect.forEach(HOURS, (now) =>
        readAt(now, boardAged(written))
      );
      expect(
        reads
          .find(({ asked }) => asked > 0)
          ?.daysOld.map((days) => days && Math.round(days * 100) / 100)
      ).toStrictEqual([0, 0.02, 1, 30.42, 684.38, 1277.5, null]);
      const refusing = yield* Effect.forEach(HOURS, (now) =>
        readAt(
          now,
          web(({ url }) => {
            if (url === PROFILE) {
              return refuse(429);
            }
            return url.endsWith("acme")
              ? page({ company: { jobs: [{ id: 7, title: "Engineer" }] } })
              : page({ job: {} });
          })
        )
      );
      expect(refusing.flatMap(({ daysOld }) => daysOld)).toStrictEqual(
        HOURS.map(() => null)
      );
    })
  );

  it.effect(
    "lists a company's jobs from its page and describes each from the job's own",
    Effect.fnUntraced(function* jobs() {
      const [posting] = yield* yc.postings("acme").pipe(
        Effect.provide([
          web(({ url }) => {
            if (url === `${SITE}/companies/acme`) {
              return page({
                company: {
                  jobs: [
                    {
                      id: 7,
                      location: "San Francisco, CA, US / Remote (US)",
                      salaryRange: "$120K - $180K",
                      title: "Engineer",
                    },
                  ],
                },
              });
            }
            return url === `${SITE}/jobs/7`
              ? page({ job: { descriptionHtml: "<p>Build & ship</p>" } })
              : refuse(404);
          }).layer,
          memory().layer,
        ])
      );
      expect(posting).toMatchObject({
        description: "<p>Build & ship</p>",
        id: "7",
        locations: [
          { name: "San Francisco, CA, United States" },
          { name: "Remote (United States)" },
        ],
        pay: [{ currency: "USD", kind: "yearly", max: 180_000, min: 120_000 }],
        url: `${SITE}/jobs/7`,
      });
    })
  );

  it.effect(
    "spells out the country codes a place ends with, which are also states'",
    Effect.fnUntraced(function* places() {
      const [posting] = yield* yc.postings("acme").pipe(
        Effect.provide([
          web(({ url }) =>
            url === `${SITE}/companies/acme`
              ? page({
                  company: {
                    jobs: [
                      {
                        id: 7,
                        location:
                          "Gurugram, HR, IN / DL, IN / Munich, Bavaria, DE / IN / Remote (US; CA) / San Jose, CA",
                        title: "Engineer",
                      },
                    ],
                  },
                })
              : page({ job: {} })
          ).layer,
          memory().layer,
        ])
      );
      expect(posting?.locations.map(({ name }) => name)).toStrictEqual([
        "Gurugram, India",
        "India",
        "Munich, Bavaria, Germany",
        "India",
        "Remote (United States; Canada)",
        "San Jose, CA",
      ]);
    })
  );

  it("finds a company's YC jobs page, never its YC profile alone", () => {
    expect(
      yc.find(`
        <a href="https://www.workatastartup.com/companies/acme">Jobs</a>
        <a href="https://www.ycombinator.com/companies/beta/jobs">Jobs</a>
        <a href="https://www.ycombinator.com/companies/gamma">Backed by YC</a>
      `)
    ).toStrictEqual(["acme", "beta"]);
  });
});
