import { JobDetail, epochHour } from "@portfolio/core/domain";
import type { CompanyRef } from "@portfolio/core/domain";
import { DateTime, Effect, Schema } from "effect";

import {
  COMPANIES_AT_ONCE,
  countByAts,
  readBoard,
  warnUnread,
} from "./board.ts";
import { settleClaims } from "./claims.ts";
import { withSlugs } from "./companies.ts";
import { geography } from "./geonames.ts";
import { isPlaceholder, normalize } from "./normalize.ts";
import { locator } from "./places.ts";
import { Records, effective } from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { openSnapshot } from "./snapshot.ts";
import { investors } from "./vc/registry.ts";

const encodeDetail = Schema.encodeSync(JobDetail);

const listed = (records: ReadonlyMap<string, CompanyRecord>) =>
  withSlugs(
    [...records]
      .filter(([, record]) => record.investors.length > 0)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([domain, record]) => ({ ...effective(record), domain }))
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
  const snapshot = yield* openSnapshot(options.out);

  const found = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* index({
      board,
      guessed,
      owns,
      searched,
      ...company
    }) {
      if (board === null) {
        return { company, guessed, jobs: [], ref: null };
      }
      const postings = yield* readBoard(board).pipe(
        Effect.map((all) =>
          all.filter(
            ({ department, title }) => owns(department) && !isPlaceholder(title)
          )
        ),
        Effect.catch((error) =>
          warnUnread(company.name, board, error).pipe(Effect.as([]))
        )
      );
      const owner: CompanyRef = {
        domain: company.domain,
        investors: company.investors,
        name: company.name,
        slug: company.slug,
      };
      const onBoard = locate(postings.map(({ locations }) => locations));
      const jobs = postings.map((posting) =>
        normalize(owner, board, posting, millis, onBoard)
      );
      for (const { detail, job, key } of jobs) {
        yield* snapshot.add("jobs", job.id, key, encodeDetail(detail));
      }
      return {
        company,
        guessed,
        jobs: jobs.map(({ job }) => job),
        ref: jobs.length > 0 ? board : null,
      };
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );

  const results = settleClaims(found);
  const written = yield* snapshot.finish({
    investors: selected,
    results,
    syncedAt: DateTime.formatIso(now),
    hour: epochHour(millis),
  });
  yield* Effect.logInfo(
    `Snapshot: ${written.jobs} jobs at ${written.companies} companies`,
    countByAts(results.map(({ ref }) => ref))
  );
});
