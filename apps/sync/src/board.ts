import { hash32 } from "@portfolio/core/ids";
import { Context, Effect, Layer, Result, Semaphore } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { detect, hinted } from "./ats/detect.ts";
import { connectors } from "./ats/registry.ts";
import type { Company } from "./companies.ts";
import { isMissing } from "./http.ts";
import type { SourceError } from "./http.ts";
import type { Finding } from "./records.ts";
import { considerHints } from "./vc/consider.ts";

const LOOKS_AGAIN_EVERY_DAYS = 14;
export const COMPANIES_AT_ONCE = 256;

export class Reading extends Context.Service<Reading, Semaphore.Semaphore>()(
  "sync/Reading"
) {
  static readonly layer = Layer.effect(Reading, Semaphore.make(16));
}

export const readBoard = Effect.fn("readBoard")(function* readBoard({
  ats,
  board,
}: BoardRef) {
  const reading = yield* Reading;
  return yield* reading.withPermits(1)(connectors[ats].postings(board));
});

export const warnUnread = (
  name: string,
  { ats, board }: BoardRef,
  error: SourceError
) =>
  Effect.logWarning(
    `${name}: ${ats} board ${board} ${
      isMissing(error)
        ? "is gone; discovery looks for another"
        : `answered ${error.status ?? "nothing"}`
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

const isBackup = ({ ats }: BoardRef) => connectors[ats].backup === true;

const ownAndBackups = (boards: readonly BoardRef[]) =>
  [boards.filter((ref) => !isBackup(ref)), boards.filter(isBackup)] as const;

const firstLive = Effect.fn("firstLive")(function* firstLive(
  company: Company,
  boards: readonly BoardRef[],
  { orQuiet = true } = {}
) {
  let answering: BoardRef | undefined;
  for (const ref of boards) {
    const result = yield* Effect.result(readBoard(ref));
    if (Result.isSuccess(result)) {
      if (result.success.length > 0) {
        return ref;
      }
      answering ??= ref;
    } else if (!isMissing(result.failure)) {
      yield* warnUnread(company.name, ref, result.failure);
      answering ??= ref;
    }
  }
  return orQuiet ? answering : undefined;
});

const search = Effect.fn("search")(function* search(company: Company) {
  const hints = yield* considerHints(company.consider);
  const [named, namedBackups] = ownAndBackups(
    hinted(company, [...company.hints, ...hints])
  );
  const own = yield* firstLive(company, named);
  if (own) {
    return { board: own, guessed: false };
  }
  const detected = yield* detect(company);
  const [found, foundBackups] = ownAndBackups(detected.boards);
  const board = yield* firstLive(company, found);
  if (board) {
    return { board, guessed: detected.guessed };
  }
  return {
    board: yield* firstLive(company, [...namedBackups, ...foundBackups], {
      orQuiet: false,
    }),
    guessed: false,
  };
});

export const findBoard = Effect.fn("findBoard")(function* findBoard(
  company: Company,
  previous: Finding,
  today: number
) {
  const due = isDue(previous.searched, today, company.domain);
  const stays =
    previous.board && !(due && isBackup(previous.board))
      ? (yield* firstLive(company, [previous.board])) !== undefined
      : !due;
  if (stays) {
    return previous;
  }
  const { board, guessed } = yield* search(company);
  return {
    board: board ?? null,
    guessed: board !== undefined && guessed,
    searched: today,
  } satisfies Finding;
});
