import { isClosed } from "@portfolio/core/domain";
import { Effect, Result, Schema } from "effect";

import { BoardRef } from "./ats/connector.ts";
import type { Posting } from "./ats/connector.ts";
import { detect } from "./ats/detect.ts";
import { connectors } from "./ats/registry.ts";
import type { Company } from "./companies.ts";
import { isMissing } from "./http.ts";
import { BOARDS } from "./overrides.ts";
import { considerHints } from "./vc/consider.ts";

const RETRY_AFTER_DAYS = 14;

export const Detected = Schema.Struct({
  boards: Schema.Array(BoardRef),
  day: Schema.Int,
  guessed: Schema.Boolean,
});
export type Detected = typeof Detected.Type;

interface LiveBoard {
  readonly detected: Detected;
  readonly postings: readonly Posting[];
  readonly ref: BoardRef | undefined;
}

const DETECT_NEXT_RUN: Detected = { boards: [], day: 0, guessed: false };
const NO_BOARD: LiveBoard = {
  detected: DETECT_NEXT_RUN,
  postings: [],
  ref: undefined,
};

export const isSettled = (
  detected: Detected | undefined,
  today: number
): detected is Detected =>
  detected !== undefined &&
  (detected.boards.length > 0 || today - detected.day < RETRY_AFTER_DAYS);

const withoutGone = (
  detected: Detected,
  gone: readonly BoardRef[]
): Detected => {
  const boards = detected.boards.filter((ref) => !gone.includes(ref));
  const moved = boards.length === 0 && gone.length > 0;
  return { ...detected, boards, day: moved ? 0 : detected.day };
};

export const liveBoard = Effect.fn("liveBoard")(function* liveBoard(
  company: Company,
  remembered: Detected | undefined,
  today: number
) {
  if (isClosed(company.status)) {
    return NO_BOARD;
  }
  const pinned = BOARDS[company.domain];
  const known = pinned
    ? { boards: [pinned], day: today, guessed: false }
    : remembered;
  const detected = isSettled(known, today)
    ? known
    : yield* considerHints(company.consider).pipe(
        Effect.flatMap((hints) =>
          detect({ ...company, hints: [...company.hints, ...hints] })
        ),
        Effect.map((found) => ({ ...found, day: today })),
        Effect.orElseSucceed(() => null)
      );
  if (detected === null) {
    return NO_BOARD;
  }

  const gone: BoardRef[] = [];
  for (const ref of detected.boards) {
    const result = yield* Effect.result(
      connectors[ref.ats].postings(ref.board)
    );
    if (Result.isSuccess(result)) {
      if (result.success.length > 0) {
        const live: LiveBoard = {
          detected: withoutGone(detected, gone),
          postings: result.success,
          ref,
        };
        return live;
      }
    } else if (isMissing(result.failure)) {
      gone.push(ref);
    } else {
      yield* Effect.logWarning(
        `${company.name}: ${ref.ats} board ${ref.board} answered ${result.failure.status ?? "nothing"}`
      );
    }
  }
  return { ...NO_BOARD, detected: withoutGone(detected, gone) };
});
