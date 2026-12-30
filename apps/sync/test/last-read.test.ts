import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";

import { postingsFile } from "../src/ats/connector.ts";
import type { BoardRef } from "../src/ats/connector.ts";
import { Reading } from "../src/board.ts";
import { SHOWN_FOR_DAYS, openBoards, systemsDown } from "../src/last-read.ts";
import { memory, refuse, stuck, web } from "./support.ts";

const TODAY = 20_000;

const onGem = (id: string) => ({
  absolute_url: `https://jobs.gem.com/acme/${id}`,
  id,
  title: "Engineer",
});
const onLever = (id: string) => ({
  hostedUrl: `https://jobs.lever.co/acme/${id}`,
  id,
  text: "Engineer",
});

const LISTED = {
  gem: (id: string) => Response.json([onGem(id)]),
  lever: (id: string) =>
    Response.json([onLever(id)], { headers: { etag: `"${id}"` } }),
};

const listedAt = (url: string) =>
  url.includes("gem.com") ? LISTED.gem("1") : LISTED.lever("1");

const Day = Schema.Struct({
  after: Schema.Literals([0, 1, SHOWN_FOR_DAYS, SHOWN_FOR_DAYS + 1]),
  answers: Schema.Literals([
    "jobs",
    "jobs",
    "gone",
    "down",
    "garbled",
    "stuck",
  ]),
});

const readOn = (
  day: number,
  refs: readonly BoardRef[],
  site: Pick<ReturnType<typeof web>, "layer">,
  store = memory()
) =>
  Effect.gen(function* oneSync() {
    const boards = yield* openBoards(day);
    const read = yield* Effect.forEach(refs, (ref) => boards.read("Acme", ref));
    yield* boards.save;
    return {
      dates: read.flatMap((jobs) => jobs.map(({ postedAt }) => postedAt)),
      down: systemsDown(boards.asked),
      ids: read.map((jobs) => jobs.map(({ id }) => id)),
    };
  }).pipe(Effect.provide([site.layer, store.layer, Reading.layer]));

describe("openBoards", () => {
  it.effect.prop(
    "shows a board's last jobs until it is gone or has not answered for a week, even after losing its HTTP cache",
    {
      ats: Schema.Literals(["gem", "lever"]),
      week: Schema.Array(Day),
    },
    Effect.fnUntraced(function* shown({ ats, week }) {
      const store = memory();
      let day = TODAY;
      let last: { day: number; id: string } | undefined;
      for (const [at, { after, answers }] of week.entries()) {
        for (const file of store.files.keys()) {
          if (file.startsWith("answers/")) {
            store.files.delete(file);
          }
        }
        day += after;
        const id = `${at}`;
        const site =
          answers === "stuck"
            ? stuck(
                () => true,
                () => refuse(503)
              )
            : web(() => {
                if (answers === "jobs") {
                  return LISTED[ats](id);
                }
                return answers === "garbled"
                  ? new Response("<html>")
                  : refuse(answers === "gone" ? 404 : 503);
              });
        if (answers === "jobs") {
          last = { day, id };
        } else if (answers === "gone") {
          last = undefined;
        }
        const reading = yield* Effect.forkChild(
          readOn(day, [{ ats, board: "acme" }], site, store)
        );
        if (answers === "stuck") {
          yield* TestClock.adjust("95 seconds");
        }
        const { ids } = yield* Fiber.join(reading);
        expect(ids).toStrictEqual([
          last && day - last.day <= SHOWN_FOR_DAYS ? [last.id] : [],
        ]);
      }
    }),
    { arbitrary: { runs: 400, size: 12 } }
  );

  it.effect.prop(
    "calls a system down when it has several boards and most did not answer, even where their last jobs are shown",
    { failing: between(0, 3), kept: Schema.Boolean, working: between(0, 3) },
    Effect.fnUntraced(function* systems({ failing, kept, working }) {
      const store = memory();
      const boards = (["gem", "lever"] as const).flatMap((ats) =>
        Array.from({ length: failing + working }, (_, at) => ({
          ats,
          board: `${ats === "gem" && at < failing ? "bad" : "good"}-${at}`,
        }))
      );
      if (kept) {
        yield* readOn(
          TODAY,
          boards,
          web(({ url }) => listedAt(url)),
          store
        );
      }
      const { down } = yield* readOn(
        TODAY,
        boards,
        web(({ url }) => (url.includes("/bad-") ? refuse(503) : listedAt(url))),
        store
      );
      expect(down).toStrictEqual(
        failing > working && failing + working > 1 ? ["gem"] : []
      );
    })
  );

  it.effect(
    "estimates only additions to a known listing, including an empty one, and starts over after cache loss",
    Effect.fnUntraced(function* dates() {
      const store = memory();
      const ref = { ats: "comeet", board: "acme/00.000" } as const;
      const listing = Effect.fnUntraced(function* listing(
        at: number,
        uids: readonly string[] | null
      ) {
        yield* TestClock.setTime(at);
        const positions = uids?.map((uid) => ({ name: "Engineer", uid }));
        const site = web(() =>
          positions
            ? new Response(
                `COMPANY_POSITIONS_DATA = ${JSON.stringify(positions)};\n`
              )
            : refuse(404)
        );
        return (yield* readOn(TODAY, [ref], site, store)).dates;
      });
      expect(yield* listing(1000, ["A"])).toStrictEqual([undefined]);
      expect(yield* listing(2000, ["A", "B"])).toStrictEqual([undefined, 2000]);
      expect(yield* listing(3000, ["B", "A", "C"])).toStrictEqual([
        2000,
        undefined,
        3000,
      ]);
      expect(yield* listing(4000, null)).toStrictEqual([]);
      expect(yield* listing(5000, ["C", "D"])).toStrictEqual([3000, undefined]);
      expect(yield* listing(6000, [])).toStrictEqual([]);
      expect(yield* listing(7000, ["E"])).toStrictEqual([7000]);
      store.files.delete(postingsFile(ref));
      expect(yield* listing(8000, ["E"])).toStrictEqual([undefined]);
      store.files.set(
        postingsFile(ref),
        JSON.stringify({ published: [{ id: "E" }] })
      );
      expect(yield* listing(9000, ["E", "F"])).toStrictEqual([
        undefined,
        undefined,
      ]);
      expect(yield* listing(10_000, ["F", "G"])).toStrictEqual([
        undefined,
        10_000,
      ]);
    })
  );

  it.effect(
    "never uses an incomplete refresh as the previous listing after cache loss",
    Effect.fnUntraced(function* partial() {
      const store = memory();
      const ref = { ats: "jobvite", board: "acme" } as const;
      const read = (fail: boolean) => {
        const site = web(({ url }) => {
          if (url.includes("/job/")) {
            return fail && url.endsWith("/B")
              ? refuse(503)
              : new Response("<p>Build</p>");
          }
          return new Response(
            '<a href="/acme/job/A">A</a><a href="/acme/job/B">B</a>'
          );
        });
        return readOn(TODAY, [ref], site, store).pipe(
          Effect.map(({ dates }) => dates)
        );
      };
      expect(yield* read(false)).toStrictEqual([undefined, undefined]);
      store.files.delete(postingsFile(ref));
      expect(yield* read(true)).toStrictEqual([]);
      expect(yield* read(false)).toStrictEqual([undefined, undefined]);
    })
  );

  it.effect(
    "shows no part of a board that was never read whole, and reads on from there",
    Effect.fnUntraced(function* partial() {
      const store = memory();
      const HOST = "https://jobs.ashbyhq.com/acme";
      const jobPostings = ["1", "2"].map((id) => ({ id, title: "Engineer" }));
      const asked: string[] = [];
      const reads = (closed: string) =>
        readOn(
          TODAY,
          [{ ats: "ashby", board: "acme" }],
          web(({ url }) => {
            asked.push(url);
            if (url === HOST) {
              return new Response(
                `window.__appData = ${JSON.stringify({ jobBoard: { jobPostings } })};\n`
              );
            }
            return url === `${HOST}/${closed}` || !url.startsWith(HOST)
              ? refuse(url.startsWith(HOST) ? 503 : 404)
              : new Response(
                  '<script type="application/ld+json">{"@type":"JobPosting"}</script>'
                );
          }),
          store
        ).pipe(Effect.map(({ ids }) => ids[0]));
      expect(yield* reads("2")).toStrictEqual([]);
      expect(yield* reads("2")).toStrictEqual([]);
      asked.length = 0;
      expect(yield* reads("none")).toStrictEqual(["1", "2"]);
      expect(asked).not.toContain(`${HOST}/1`);
      const down = yield* readOn(
        TODAY,
        [{ ats: "ashby", board: "acme" }],
        web(() => refuse(503)),
        store
      );
      expect(down.ids).toStrictEqual([["1", "2"]]);
    })
  );

  it.effect(
    "does not call Workday down over its weekly maintenance, and does an hour after",
    Effect.fnUntraced(function* maintenance() {
      const store = memory();
      const boards = ["acme", "initech"].map((tenant) => ({
        ats: "workday" as const,
        board: `${tenant}.wd5.myworkdayjobs.com/Careers`,
      }));
      const open = web(({ method }) =>
        method === "POST"
          ? Response.json({
              jobPostings: [{ externalPath: "/job/1", title: "Engineer" }],
              total: 1,
            })
          : Response.json({ jobPostingInfo: { jobDescription: "Build" } })
      );
      yield* readOn(TODAY, boards, open, store);

      const at = Effect.fnUntraced(function* at(time: string) {
        yield* TestClock.setTime(Date.parse(time));
        return yield* readOn(
          TODAY,
          boards,
          web(() => refuse(503)),
          store
        );
      });
      const ids = [["/job/1"], ["/job/1"]];
      expect(yield* at("2026-12-26T02:59:00-08:00")).toMatchObject({
        down: [],
        ids,
      });
      expect(yield* at("2026-12-26T03:59:00-08:00")).toMatchObject({
        down: ["workday"],
        ids,
      });
    })
  );
});
