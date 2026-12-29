import { CompanyStatus, epochDay, epochHour } from "@portfolio/core/domain";
import { Clock, Effect, Schema } from "effect";

import type { Posting } from "./ats/connector.ts";
import { COMPANIES_AT_ONCE, countByAts } from "./board.ts";
import { settleClaims } from "./claims.ts";
import { geography } from "./geonames.ts";
import { failIfDown, openBoards } from "./last-read.ts";
import { logosOf } from "./logos.ts";
import { newestOfEach, placed, prepare } from "./normalize.ts";
import { isOpening } from "./openings.ts";
import { locator } from "./places.ts";
import { Records, addressed, effective } from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { writeSnapshot } from "./snapshot.ts";
import { investors } from "./vc/registry.ts";
import { dateYCBoards } from "./yc-dates.ts";

const isListed = Schema.is(CompanyStatus);

const listed = (records: ReadonlyMap<string, CompanyRecord>) =>
  addressed(records).flatMap(({ domain, record, slug }) => {
    const { status, ...company } = effective(record);
    return isListed(status) ? [{ ...company, domain, slug, status }] : [];
  });

export const sync = Effect.fn("sync")(function* sync(options: {
  readonly limit: number | undefined;
  readonly only: readonly string[];
  readonly out: string;
}) {
  const millis = yield* Clock.currentTimeMillis;
  const records = yield* Records;
  const { known, locate } = yield* Effect.all(
    { known: records.read, locate: Effect.map(geography, locator) },
    { concurrency: "unbounded" }
  );
  const selected = investors
    .map(({ investor }) => investor)
    .filter(
      ({ slug }) => options.only.length === 0 || options.only.includes(slug)
    );
  const slugs = new Set(selected.map(({ slug }) => slug));
  const companies = listed(known)
    .filter((company) => company.investors.some((slug) => slugs.has(slug)))
    .slice(0, options.limit);
  yield* Effect.logInfo(`${companies.length} companies to index`);

  const boards = yield* openBoards(epochDay(millis));
  const listedBoards = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* index({
      board,
      guessed,
      owns,
      part,
      place,
      searched,
      ...company
    }) {
      const postings =
        board === null ? [] : yield* boards.read(company.name, board);
      const withJobs = (open: readonly Posting[]) => ({
        board,
        company,
        guessed,
        part,
        jobs: prepare(
          open.filter(
            ({ department, title }) => owns(department) && isOpening(title)
          ),
          millis,
          place
        ),
      });
      return board?.ats === "yc"
        ? { yc: { board: board.board, postings }, withJobs }
        : withJobs(postings);
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );
  yield* boards.save;
  const dated = yield* dateYCBoards(
    listedBoards.flatMap((row) => ("yc" in row ? [row.yc] : []))
  );
  const read = listedBoards.map((row) =>
    "yc" in row ? row.withJobs(dated.get(row.yc.board) ?? row.yc.postings) : row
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
      ref: jobs.length > 0 ? board : null,
    };
  });

  const results = settleClaims(found).filter(({ jobs }) => jobs.length > 0);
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
  yield* failIfDown(boards.down());
});
