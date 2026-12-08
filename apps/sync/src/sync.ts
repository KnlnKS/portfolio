import { JobDetail, epochDay } from "@portfolio/core/domain";
import type { CompanyRef } from "@portfolio/core/domain";
import { DateTime, Effect, Schema } from "effect";

import { Detected, liveBoard } from "./board.ts";
import { settleClaims } from "./claims.ts";
import { mergeCompanies, statusCounts } from "./companies.ts";
import { geography } from "./geonames.ts";
import { normalize } from "./normalize.ts";
import { gazetteer } from "./places.ts";
import { openSnapshot } from "./snapshot.ts";
import { Store } from "./store.ts";
import { PortfolioCompany } from "./vc/connector.ts";
import type { VcConnector } from "./vc/connector.ts";
import { investors } from "./vc/registry.ts";

const CONCURRENCY = 16;
const CHECKPOINT = 500;

const Detection = Schema.Record(Schema.String, Detected);

const encodeDetail = Schema.encodeSync(JobDetail);

const portfolioOf = Effect.fn("portfolioOf")(function* portfolioOf({
  investor,
  portfolio,
}: VcConnector) {
  const store = yield* Store;
  const file = `portfolios/${investor.slug}.json`;
  const companies = yield* portfolio.pipe(
    Effect.tap((fresh) => store.write(file, fresh)),
    Effect.catch((error) =>
      Effect.logWarning(
        `${investor.name} failed, using its last list`,
        error
      ).pipe(
        Effect.andThen(store.read(file, Schema.Array(PortfolioCompany))),
        Effect.map((last) => last ?? [])
      )
    )
  );
  yield* Effect.logInfo(
    `${investor.name}: ${companies.length} companies`,
    statusCounts(companies)
  );
  return { companies, investor };
});

export const sync = Effect.fn("sync")(function* sync(options: {
  readonly limit: number | undefined;
  readonly only: readonly string[];
  readonly out: string;
}) {
  const store = yield* Store;
  const now = yield* DateTime.now;
  const millis = DateTime.toEpochMillis(now);
  const today = epochDay(millis);
  const selected = investors.filter(
    ({ investor }) =>
      options.only.length === 0 || options.only.includes(investor.slug)
  );

  const { locate, portfolios } = yield* Effect.all(
    {
      locate: Effect.map(geography, gazetteer),
      portfolios: Effect.forEach(selected, portfolioOf, {
        concurrency: "unbounded",
      }),
    },
    { concurrency: "unbounded" }
  );
  const companies = mergeCompanies(portfolios).slice(0, options.limit);
  yield* Effect.logInfo(`${companies.length} companies to index`);

  const detection = { ...(yield* store.read("detection.json", Detection)) };
  const snapshot = yield* openSnapshot(options.out);
  let done = 0;

  const found = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* index(company) {
      const { detected, postings, ref } = yield* liveBoard(
        company,
        detection[company.domain],
        today
      );
      detection[company.domain] = detected;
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
      done += 1;
      if (done % CHECKPOINT === 0) {
        yield* store.write("detection.json", detection);
        yield* Effect.logInfo(`${done} / ${companies.length} companies`);
      }
      return {
        company: {
          ...owner,
          description: company.description,
          status: company.status,
        },
        guessed: detected.guessed,
        jobs: jobs.map(({ job }) => job),
        ref,
      };
    }),
    { concurrency: CONCURRENCY }
  );
  yield* store.write("detection.json", detection);

  const results = settleClaims(found);

  const written = yield* snapshot.finish({
    investors: selected.map(({ investor }) => investor),
    results,
    syncedAt: DateTime.formatIso(now),
    today,
  });
  const boards: Record<string, number> = {};
  for (const { ref } of results) {
    const ats = ref?.ats ?? "none";
    boards[ats] = (boards[ats] ?? 0) + 1;
  }
  yield* Effect.logInfo(
    `Snapshot: ${written.jobs} jobs at ${written.companies} companies`,
    boards
  );
});
