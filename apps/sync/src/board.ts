import { isClosed } from "@portfolio/core/domain";
import { hash32 } from "@portfolio/core/ids";
import { Context, Effect, Layer, Result, Semaphore } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { detect, hinted } from "./ats/detect.ts";
import { connectors } from "./ats/registry.ts";
import type { Company } from "./companies.ts";
import { isMissing } from "./http.ts";
import type { SourceError } from "./http.ts";
import type { CompanyRecord } from "./records.ts";
import { considerHints } from "./vc/consider.ts";

const LOOKS_AGAIN_EVERY_DAYS = 14;

export type Finding = Pick<CompanyRecord, "board" | "guessed" | "searched">;

const NOTHING_FOUND: Finding = {};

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

export const countByAts = (boards: readonly (BoardRef | undefined)[]) => {
  const counts: Record<string, number> = {};
  for (const board of boards) {
    const ats = board?.ats ?? "none";
    counts[ats] = (counts[ats] ?? 0) + 1;
  }
  return counts;
};

const daysSinceItsTurn = (domain: string, today: number) =>
  (today + hash32(domain)) % LOOKS_AGAIN_EVERY_DAYS;

export const isDue = (
  searched: number | undefined,
  today: number,
  domain: string
) =>
  searched === undefined || today - searched > daysSinceItsTurn(domain, today);

const firstLive = Effect.fn("firstLive")(function* firstLive(
  company: Company,
  boards: readonly BoardRef[]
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
  return answering;
});

const search = Effect.fn("search")(function* search(company: Company) {
  const hints = yield* considerHints(company.consider);
  const named = yield* firstLive(
    company,
    hinted(company, [...company.hints, ...hints])
  );
  if (named) {
    return { board: named, guessed: false };
  }
  const { boards, guessed } = yield* detect(company);
  return { board: yield* firstLive(company, boards), guessed };
});

export const findBoard = Effect.fn("findBoard")(function* findBoard(
  company: Company,
  known: CompanyRecord | undefined,
  today: number
) {
  const kept: Finding = {
    board: known?.board,
    guessed: known?.guessed,
    searched: known?.searched,
  };
  if (
    isClosed(known?.override?.status ?? company.status) ||
    known?.override?.board !== undefined
  ) {
    return NOTHING_FOUND;
  }
  if (kept.board) {
    if (yield* firstLive(company, [kept.board])) {
      return kept;
    }
  } else if (!isDue(kept.searched, today, company.domain)) {
    return kept;
  }
  const found = yield* search(company).pipe(Effect.orElseSucceed(() => null));
  if (found === null) {
    return null;
  }
  const finding: Finding = {
    board: found.board,
    guessed: found.board && found.guessed ? true : undefined,
    searched: today,
  };
  return finding;
});
