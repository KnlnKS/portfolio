import { CompanyStatus, epochHour } from "@portfolio/core/domain";
import { Array, DateTime, Effect, Schema } from "effect";

import {
  COMPANIES_AT_ONCE,
  countByAts,
  readBoard,
  warnUnread,
} from "./board.ts";
import { settleClaims } from "./claims.ts";
import { withSlugs } from "./companies.ts";
import { geography } from "./geonames.ts";
import { logosOf } from "./logos.ts";
import { isPlaceholder, newestOfEach, placed, prepare } from "./normalize.ts";
import { locator } from "./places.ts";
import { Records, effective } from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { writeSnapshot } from "./snapshot.ts";
import { investors } from "./vc/registry.ts";

const isListed = Schema.is(CompanyStatus);

const listed = (records: ReadonlyMap<string, CompanyRecord>) =>
  withSlugs(
    [...records]
      .filter(([, record]) => record.investors.length > 0)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .flatMap(([domain, record]) => {
        const { status, ...company } = effective(record);
        return isListed(status) ? [{ ...company, domain, status }] : [];
      })
  );

export const sync = Effect.fn("sync")(function* sync(options: {
  readonly limit: number | undefined;
  readonly only: readonly string[];
  readonly out: string;
}) {
  const now = yield* DateTime.now;
  const millis = DateTime.toEpochMillis(now);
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

  const read = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* index({
      board,
      guessed,
      owns,
      searched,
      ...company
    }) {
      const postings =
        board === null
          ? []
          : yield* readBoard(board).pipe(
              Effect.map((all) =>
                all.filter(
                  ({ department, title }) =>
                    owns(department) && !isPlaceholder(title)
                )
              ),
              Effect.catch((error) =>
                warnUnread(company.name, board, error).pipe(Effect.as([]))
              )
            );
      return {
        board,
        company,
        guessed,
        jobs: prepare(postings, millis),
        locations: postings.map(({ locations }) => locations),
      };
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );
  const onBoardOf = locate(read.flatMap(({ locations }) => locations));
  const found = read.map(({ board, company, guessed, jobs, locations }) => ({
    company,
    guessed,
    jobs: newestOfEach(Array.zipWith(jobs, onBoardOf(locations), placed)),
    ref: jobs.length > 0 ? board : null,
  }));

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
    syncedAt: DateTime.formatIso(now),
    hour: epochHour(millis),
  });
  yield* Effect.logInfo(
    `Snapshot: ${written.jobs} jobs at ${written.companies} companies`,
    countByAts(results.map(({ ref }) => ref))
  );
});
