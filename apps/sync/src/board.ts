import { hash32 } from "@portfolio/core/ids";
import {
  Cache,
  Context,
  Effect,
  Fiber,
  Layer,
  Record,
  Result,
  Semaphore,
} from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { detect, hinted, namedAfter } from "./ats/detect.ts";
import { connectors, isBackup } from "./ats/registry.ts";
import type { Company } from "./companies.ts";
import { broken, isMissing, sourceFailure } from "./http.ts";
import type { SourceError } from "./http.ts";
import { hasOpening } from "./openings.ts";
import type { Finding } from "./records.ts";
import { isWithin } from "./url.ts";
import { considerHints } from "./vc/consider.ts";

const LOOKS_AGAIN_EVERY_DAYS = 14;
export const COMPANIES_AT_ONCE = 256;
export const BOARDS_AT_ONCE = 16;
const STOPS_WITHIN = "5 seconds";

export class Reading extends Context.Service<Reading, Semaphore.Semaphore>()(
  "sync/Reading"
) {
  static readonly layer = Layer.effect(Reading, Semaphore.make(BOARDS_AT_ONCE));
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

const hiringOn = (board: BoardRef) => {
  const { hiring } = connectors[board.ats];
  return hiring
    ? inTurn(board, hiring(board.board))
    : Effect.map(readBoard(board), hasOpening);
};

type Prospect = Pick<Company, "domain" | "name" | "status">;

export const boardSearch = Effect.fn("boardSearch")(function* boardSearch(
  today: number
) {
  const slots = Record.map(connectors, () =>
    Semaphore.makeUnsafe(BOARDS_AT_ONCE)
  );
  const boards = yield* Cache.make({
    capacity: Infinity,
    lookup: (ref: BoardRef) =>
      Effect.provideService(hiringOn(ref), Reading, slots[ref.ats]),
  });
  const sites = yield* Cache.make({ capacity: Infinity, lookup: detect });
  const check = (ref: BoardRef) => Cache.get(boards, ref);
  const scan = ({ domain, name, status }: Prospect) =>
    Cache.get(sites, { domain, name, status });

  const plan = (company: Prospect, { board, searched }: Finding) => {
    if (
      board &&
      company.status === "acquired" &&
      !(board.ats === "careers"
        ? isWithin(board.board, company.domain)
        : namedAfter(board, company))
    ) {
      return { due: true, checkFirst: null };
    }
    const due = isDue(searched, today, company.domain);
    return {
      due,
      checkFirst: board && !(due && isBackup(board)) ? board : null,
    };
  };

  const prepare = Effect.fnUntraced(function* prepare(
    company: Prospect,
    previous: Finding
  ) {
    const { checkFirst, due } = plan(company, previous);
    const board =
      checkFirst ?? (due ? (yield* scan(company)).boards[0] : undefined);
    if (board) {
      yield* check(board);
    }
  }, Effect.ignore());

  const firstLive = Effect.fn("firstLive")(function* firstLive(
    company: Company,
    refs: readonly BoardRef[],
    guessed: boolean
  ) {
    let quiet: Live | undefined;
    for (const board of refs) {
      const result = yield* Effect.result(check(board));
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
    const detected = yield* scan(company);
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

  const find = Effect.fn("findBoard")(function* findBoard(
    company: Company,
    previous: Finding
  ) {
    const { checkFirst, due } = plan(company, previous);
    const kept = checkFirst
      ? yield* firstLive(company, [checkFirst], previous.guessed)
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
  return { find, prepare };
});
