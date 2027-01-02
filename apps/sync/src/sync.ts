import { epochHour, isVisibleFunction } from "@portfolio/core/domain";
import { Clock, Effect } from "effect";

import { countByAts } from "./board.ts";
import { settleClaims } from "./claims.ts";
import { geography } from "./geonames.ts";
import { failIfDown, systemsDown } from "./last-read.ts";
import { logosOf } from "./logos.ts";
import { newestOfEach, placed } from "./normalize.ts";
import { locator } from "./places.ts";
import { loadBatches, readCompanies, selection } from "./read.ts";
import type { Batch, Company } from "./read.ts";
import { writeSnapshot } from "./snapshot.ts";

export const combine = Effect.fnUntraced(function* combine(
  companies: readonly Company[],
  batches: readonly Batch[]
) {
  const rows = batches.flatMap(({ jobs }) => Object.entries(jobs));
  if (rows.length !== companies.length) {
    return yield* Effect.die(
      "Board results do not match the company count. A partial snapshot would omit jobs. Fix: rerun all board readers together."
    );
  }
  const byDomain = new Map(rows);
  const read = [];
  for (const {
    board,
    guessed,
    owns,
    part,
    place,
    searched,
    ...company
  } of companies) {
    const jobs = byDomain
      .get(company.domain)
      ?.filter(({ job }) => isVisibleFunction(job.fn));
    if (!jobs) {
      return yield* Effect.die(
        `Missing board for ${company.domain}. The snapshot would be incomplete. Fix: rerun the board readers.`
      );
    }
    if (jobs.length) {
      read.push({ board, company, guessed, part, jobs });
    }
  }
  return read;
});

export const sync = Effect.fn("sync")(function* sync(options: {
  readonly limit?: number | undefined;
  readonly only?: readonly string[];
  readonly out: string;
  readonly assemble?: boolean;
}) {
  const millis = yield* Clock.currentTimeMillis;
  const { locate, source, uploaded } = yield* Effect.all(
    {
      locate: Effect.map(geography, locator),
      source: selection(options.only, options.limit),
      uploaded: options.assemble ? loadBatches : Effect.succeed(undefined),
    },
    { concurrency: "unbounded" }
  );
  const { companies, selected } = source;
  const batches = uploaded ?? [yield* readCompanies(companies)];
  const read = yield* combine(companies, batches);
  const asked = batches.flatMap((batch) => batch.asked);
  const answered = asked.filter((board) => board.answered).length;
  yield* Effect.logInfo(
    `${answered} of ${asked.length} boards answered for ${companies.length} companies`
  );
  const onBoardWith = locate(
    read.flatMap(({ jobs }) => jobs.flatMap(({ locations }) => locations))
  );
  const found = read.map(({ board, company, guessed, jobs, part }) => {
    const onBoard = onBoardWith(jobs.flatMap(({ locations }) => locations));
    return {
      company,
      guessed,
      part,
      jobs: newestOfEach(jobs.map((job) => placed(onBoard, job))),
      ref: board,
    };
  });

  const results = settleClaims(found);
  const backing = new Set(results.flatMap(({ company }) => company.investors));
  const backers = selected.filter(({ slug }) => backing.has(slug));
  const logos = yield* logosOf([
    ...new Set([
      ...backers.map(({ domain }) => domain),
      ...results.map(({ company }) => company.domain),
    ]),
  ]);
  const written = yield* writeSnapshot(options.out, {
    investors: backers,
    logos,
    results,
    hour: epochHour(millis),
  });
  yield* Effect.logInfo(
    `Snapshot: ${written.jobs} jobs at ${written.companies} companies`,
    countByAts(results.map(({ ref }) => ref))
  );
  return yield* failIfDown(systemsDown(asked));
});
