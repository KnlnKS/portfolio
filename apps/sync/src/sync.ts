import { JobDetail, epochDay, isClosed } from "@portfolio/core/domain";
import type { CompanyRef } from "@portfolio/core/domain";
import { shardPath } from "@portfolio/core/ids";
import { Array as Arr, DateTime, Effect, Result, Schema } from "effect";

import { Posting } from "./ats/connector.ts";
import { BoardRef, detect, namedAfter } from "./ats/detect.ts";
import { connectors } from "./ats/registry.ts";
import { mergeCompanies, statusCounts } from "./companies.ts";
import type { Company } from "./companies.ts";
import { isMissing } from "./http.ts";
import { normalize } from "./normalize.ts";
import { openSnapshot } from "./snapshot.ts";
import { Store } from "./store.ts";
import { PortfolioCompany } from "./vc/connector.ts";
import type { VcConnector } from "./vc/connector.ts";
import { investors } from "./vc/registry.ts";

const CONCURRENCY = 16;
const CHECKPOINT = 500;
// How long a company with no detectable board waits before being re-scanned.
const RETRY_DAYS = 14;

const Detection = Schema.Record(
  Schema.String,
  Schema.Struct({ boards: Schema.Array(BoardRef), day: Schema.Int })
);
type Detected = (typeof Detection.Type)[string];

const encodeDetail = Schema.encodeSync(JobDetail);
const boardKey = ({ ats, board }: BoardRef) => `${ats}:${board}`;

// A firm whose site is down or redesigned keeps its last known portfolio.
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

const postingsOf = Effect.fn("postingsOf")(function* postingsOf({
  ats,
  board,
}: BoardRef) {
  const connector = connectors[ats];
  if (!connector.perJob) {
    return yield* connector.postings(board, new Map());
  }
  const store = yield* Store;
  const file = `postings/${ats}/${encodeURIComponent(board)}.json`;
  const known = (yield* store.read(file, Schema.Array(Posting))) ?? [];
  const postings = yield* connector.postings(
    board,
    new Map(known.map((posting) => [posting.id, posting]))
  );
  yield* store.write(file, postings);
  return postings;
});

// Looked for again next run.
const NO_BOARD: {
  readonly detected: Detected;
  readonly postings: readonly Posting[];
  readonly ref: BoardRef | undefined;
} = { detected: { boards: [], day: 0 }, postings: [], ref: undefined };

/** The company's live board and postings: the first candidate with any. */
const boardOf = Effect.fn("boardOf")(function* boardOf(
  company: Company,
  cached: Detected | undefined,
  today: number
) {
  const fresh =
    cached && (cached.boards.length > 0 || today - cached.day < RETRY_DAYS);
  const candidates = fresh
    ? cached.boards
    : yield* detect(company).pipe(Effect.orElseSucceed(() => null));
  // Detection that could not finish is not remembered.
  if (candidates === null) {
    return NO_BOARD;
  }
  const gone = new Set<BoardRef>();

  for (const ref of candidates) {
    const result = yield* Effect.result(postingsOf(ref));
    if (Result.isSuccess(result) && result.success.length > 0) {
      return {
        detected: { boards: candidates, day: fresh ? cached.day : today },
        postings: result.success,
        ref,
      };
    }
    if (Result.isFailure(result)) {
      if (isMissing(result.failure)) {
        gone.add(ref);
      } else {
        yield* Effect.logWarning(
          `${company.name}: ${ref.ats} board ${ref.board} answered ${result.failure.status ?? "nothing"}`
        );
      }
    }
  }
  const boards = candidates.filter((ref) => !gone.has(ref));
  // A board that vanished means the company moved: look again next run.
  const day = gone.size > 0 && boards.length === 0 ? 0 : today;
  return {
    detected: { boards, day: fresh && gone.size === 0 ? cached.day : day },
    postings: [],
    ref: undefined,
  };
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

  const portfolios = yield* Effect.forEach(selected, portfolioOf, {
    concurrency: "unbounded",
  });
  const companies = mergeCompanies(portfolios).slice(0, options.limit);
  yield* Effect.logInfo(`${companies.length} companies to index`);

  const detection = { ...(yield* store.read("detection.json", Detection)) };
  const snapshot = yield* openSnapshot(options.out);
  let done = 0;

  const found = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* index(company) {
      // Acquired and shut-down companies are listed, but any jobs on their
      // site belong to someone else.
      const { detected, postings, ref } = isClosed(company.status)
        ? NO_BOARD
        : yield* boardOf(company, detection[company.domain], today);
      detection[company.domain] = detected;
      const owner: CompanyRef = {
        domain: company.domain,
        investors: company.investors,
        name: company.name,
        slug: company.slug,
      };
      const jobs = ref
        ? postings.map((posting) => normalize(owner, ref, posting, millis))
        : [];
      for (const { detail, job, key } of jobs) {
        yield* snapshot.add(
          shardPath("jobs", job.id),
          key,
          encodeDetail(detail)
        );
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
        jobs: jobs.map(({ job }) => job),
        ref,
      };
    }),
    { concurrency: CONCURRENCY }
  );
  yield* store.write("detection.json", detection);

  // Acquired companies and namesakes resolve to someone else's board, which
  // would list its jobs once per claimant. A shared board goes to the
  // claimant it is named after, the one with the most investors if several.
  const claims = Arr.groupBy(found, ({ ref }) => (ref ? boardKey(ref) : ""));
  const results = found.map((result) => {
    const { ref } = result;
    const rivals = ref ? (claims[boardKey(ref)] ?? []) : [];
    if (!ref || rivals.length === 1) {
      return result;
    }
    const [owner] = rivals
      .filter(({ company }) => namedAfter(ref, company))
      .toSorted(
        (a, b) => b.company.investors.length - a.company.investors.length
      );
    return owner === result ? result : { ...result, jobs: [], ref: undefined };
  });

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
