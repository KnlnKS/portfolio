import { JobDetail, epochDay, isClosed } from "@portfolio/core/domain";
import type { CompanyRef } from "@portfolio/core/domain";
import { DateTime, Effect, Schema } from "effect";

import type { Posting } from "./ats/connector.ts";
import { countByAts, readBoard, warnUnread } from "./board.ts";
import { settleClaims } from "./claims.ts";
import { withSlugs } from "./companies.ts";
import { geography } from "./geonames.ts";
import { normalize } from "./normalize.ts";
import { locator } from "./places.ts";
import { Records } from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { openSnapshot } from "./snapshot.ts";
import { investors } from "./vc/registry.ts";

const COMPANIES_AT_ONCE = 256;

const encodeDetail = Schema.encodeSync(JobDetail);

const listed = (records: ReadonlyMap<string, CompanyRecord>) =>
  withSlugs(
    [...records]
      .filter(([, { investors: listedBy }]) => listedBy.length > 0)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([domain, { override, ...record }]) => ({
        board:
          override?.board === undefined
            ? record.board
            : (override.board ?? undefined),
        description: record.description ?? "",
        domain,
        guessed: record.guessed === true,
        investors: record.investors,
        name: override?.name ?? record.name,
        status: override?.status ?? record.status ?? null,
      }))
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
    Effect.fnUntraced(function* index({ board, guessed, ...company }) {
      const ref = isClosed(company.status) ? undefined : board;
      const postings: readonly Posting[] = ref
        ? yield* readBoard(ref).pipe(
            Effect.catch((error) =>
              warnUnread(company.name, ref, error).pipe(Effect.as([]))
            )
          )
        : [];
      const owner: CompanyRef = {
        domain: company.domain,
        investors: company.investors,
        name: company.name,
        slug: company.slug,
      };
      const onBoard = locate(postings.map(({ locations }) => locations));
      const jobs = ref
        ? postings.map((posting) =>
            normalize(owner, ref, posting, millis, onBoard)
          )
        : [];
      for (const { detail, job, key } of jobs) {
        yield* snapshot.add("jobs", job.id, key, encodeDetail(detail));
      }
      return {
        company,
        guessed,
        jobs: jobs.map(({ job }) => job),
        ref: jobs.length > 0 ? ref : undefined,
      };
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );

  const results = settleClaims(found);
  const written = yield* snapshot.finish({
    investors: selected,
    results,
    syncedAt: DateTime.formatIso(now),
    today: epochDay(millis),
  });
  yield* Effect.logInfo(
    `Snapshot: ${written.jobs} jobs at ${written.companies} companies`,
    countByAts(results.map(({ ref }) => ref))
  );
});
