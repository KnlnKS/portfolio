import { describe, expect, it } from "@effect/vitest";
import { between } from "@portfolio/core/test/support";
import { Effect, Fiber, Schema } from "effect";
import { TestClock } from "effect/testing";

import type { BoardRef } from "../src/ats/connector.ts";
import { Reading } from "../src/board.ts";
import { SHOWN_FOR_DAYS, openBoards } from "../src/last-read.ts";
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
      down: boards.down(),
      ids: read.map((jobs) => jobs.map(({ id }) => id)),
    };
  }).pipe(Effect.provide([site.layer, store.layer, Reading.layer]));

describe("openBoards", () => {
  it.effect.prop(
    "shows a board's last jobs until it is gone or has not answered for a week, whether or not its system keeps answers itself",
    {
      ats: Schema.Literals(["gem", "lever"]),
      week: Schema.Array(Day),
    },
    Effect.fnUntraced(function* shown({ ats, week }) {
      const store = memory();
      let day = TODAY;
      let last: { day: number; id: string } | undefined;
      for (const [at, { after, answers }] of week.entries()) {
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
        yield* TestClock.adjust("95 seconds");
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
      expect(yield* at("2026-12-26T02:59:00-08:00")).toStrictEqual({
        down: [],
        ids,
      });
      expect(yield* at("2026-12-26T03:59:00-08:00")).toStrictEqual({
        down: ["workday"],
        ids,
      });
    })
  );
});
