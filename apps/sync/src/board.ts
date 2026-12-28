import { hash32 } from "@portfolio/core/ids";
import { Context, Effect, Fiber, Layer, Result, Semaphore } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { detect, hinted } from "./ats/detect.ts";
import { connectors, isBackup } from "./ats/registry.ts";
import type { Company } from "./companies.ts";
import { broken, isMissing, sourceFailure } from "./http.ts";
import type { SourceError } from "./http.ts";
import { isOpening } from "./openings.ts";
import type { Finding } from "./records.ts";
import { considerHints } from "./vc/consider.ts";

const LOOKS_AGAIN_EVERY_DAYS = 14;
export const COMPANIES_AT_ONCE = 256;
const STOPS_WITHIN = "5 seconds";

export class Reading extends Context.Service<Reading, Semaphore.Semaphore>()(
  "sync/Reading"
) {
  static readonly layer = Layer.effect(Reading, Semaphore.make(16));
}

const abandonedWhenLate = Effect.fnUntraced(function* abandonedWhenLate<A, R>(
  { ats, board }: BoardRef,
  read: Effect.Effect<A, SourceError, R>
) {
  const { readWithin = "90 seconds" } = connectors[ats];
  const reader = yield* Effect.forkDetach(read);
  return yield* Fiber.join(reader).pipe(
    Effect.timeoutOrElse({
      duration: readWithin,
      orElse: () =>
        Fiber.interrupt(reader).pipe(
          Effect.timeoutOption(STOPS_WITHIN),
          Effect.andThen(
            Effect.fail(
              broken(`${ats}/${board}`, `was not read within ${readWithin}`)
            )
          )
        ),
    }),
    Effect.ensuring(Effect.forkDetach(Fiber.interrupt(reader)))
  );
});

const inTurn = Effect.fnUntraced(function* inTurn<A, R>(
  ref: BoardRef,
  read: Effect.Effect<A, SourceError, R>
) {
  const reading = yield* Reading;
  return yield* reading.withPermits(1)(abandonedWhenLate(ref, read));
});

export const readBoard = Effect.fn("readBoard")((ref: BoardRef) =>
  inTurn(ref, connectors[ref.ats].postings(ref.board))
);

export const warnUnread = (
  name: string,
  { ats, board }: BoardRef,
  error: SourceError
) =>
  Effect.logWarning(
    `${name}: ${ats} board ${board} ${
      isMissing(error)
        ? "is gone; discovery looks for another"
        : sourceFailure(error)
    }`
  );

export const countByAts = (boards: readonly (BoardRef | null)[]) => {
  const counts: Record<string, number> = {};
  for (const board of boards) {
    const ats = board?.ats ?? "none";
    counts[ats] = (counts[ats] ?? 0) + 1;
  }
  return counts;
};

const daysSinceItsTurn = (domain: string, today: number) =>
  (today + hash32(domain)) % LOOKS_AGAIN_EVERY_DAYS;

export const isDue = (searched: number | null, today: number, domain: string) =>
  searched === null || today - searched > daysSinceItsTurn(domain, today);

const ownAndBackups = (boards: readonly BoardRef[]) =>
  [boards.filter((ref) => !isBackup(ref)), boards.filter(isBackup)] as const;

interface Live {
  readonly board: BoardRef;
  readonly guessed: boolean;
  readonly hiring: boolean;
}

const firstLive = Effect.fn("firstLive")(function* firstLive(
  company: Company,
  boards: readonly BoardRef[],
  guessed: boolean
) {
  let quiet: Live | undefined;
  for (const board of boards) {
    const { hiring } = connectors[board.ats];
    const result = yield* Effect.result(
      hiring
        ? inTurn(board, hiring(board.board))
        : Effect.map(readBoard(board), (jobs) =>
            jobs.some(({ title }) => isOpening(title))
          )
    );
    if (Result.isSuccess(result)) {
      if (result.success) {
        return { board, guessed, hiring: true } satisfies Live;
      }
    } else if (isMissing(result.failure)) {
      continue;
    } else {
      yield* warnUnread(company.name, board, result.failure);
    }
    quiet ??= { board, guessed, hiring: false };
  }
  return quiet;
});

const search = Effect.fn("search")(function* search(company: Company) {
  const hints = yield* considerHints(company.consider);
  const [named, namedBackups] = ownAndBackups(
    hinted(company, [...company.hints, ...hints])
  );
  const own = yield* firstLive(company, named, false);
  if (own?.hiring) {
    return own;
  }
  const detected = yield* detect(company);
  const [found, foundBackups] = ownAndBackups(detected.boards);
  const other = yield* firstLive(company, found, detected.guessed);
  const live = other?.hiring ? other : (own ?? other);
  if (live) {
    return live;
  }
  const backup = yield* firstLive(
    company,
    [...namedBackups, ...foundBackups],
    false
  );
  return backup?.hiring ? backup : undefined;
});

export const findBoard = Effect.fn("findBoard")(function* findBoard(
  company: Company,
  previous: Finding,
  today: number
) {
  const due = isDue(previous.searched, today, company.domain);
  const kept =
    previous.board && !(due && isBackup(previous.board))
      ? yield* firstLive(company, [previous.board], previous.guessed)
      : undefined;
  if (kept?.hiring || (!due && (kept || !previous.board))) {
    return previous;
  }
  const found = (yield* search(company)) ?? kept;
  return {
    board: found?.board ?? null,
    guessed: found?.guessed ?? false,
    searched: today,
  } satisfies Finding;
});
