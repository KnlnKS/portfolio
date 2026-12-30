import { Array as Arr, Clock, Effect, Schema } from "effect";
import { HttpClient, HttpClientError } from "effect/http";

import { Ats, SavedPostings, postingsFile } from "./ats/connector.ts";
import type { BoardRef, Posting } from "./ats/connector.ts";
import { connectors } from "./ats/registry.ts";
import { readBoard, warnUnread } from "./board.ts";
import { OnLastAnswer, isMissing, sourceFailure, usingLast } from "./http.ts";
import type { SourceError } from "./http.ts";
import { Store } from "./store.ts";

export const SHOWN_FOR_DAYS = 7;
const GONE = 0;
const FILE = "last-read.json";
const Days = Schema.Record(Schema.String, Schema.Int);

const answeringNothing = HttpClient.make((request) =>
  Effect.fail(
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request }),
    })
  )
);

const keptBySystem = (ref: BoardRef) =>
  readBoard(ref).pipe(
    Effect.provideService(HttpClient.HttpClient, answeringNothing),
    Effect.orElseSucceed(() => null)
  );

const datedOnceSeen = (
  open: readonly Posting[],
  last: readonly Posting[],
  now: number | undefined
) => {
  const dates = new Map(last.map(({ id, postedAt }) => [id, postedAt]));
  return open.map((posting) => ({
    ...posting,
    postedAt:
      posting.postedAt ?? (dates.has(posting.id) ? dates.get(posting.id) : now),
  }));
};

const readKept = Effect.fnUntraced(function* readKept(ref: BoardRef) {
  const store = yield* Store;
  return (yield* store.read(postingsFile(ref), SavedPostings))?.published;
});

const readFresh = Effect.fnUntraced(function* readFresh(
  ref: BoardRef,
  hasAnswered: boolean
) {
  if (connectors[ref.ats].keepsLast) {
    return yield* readBoard(ref);
  }
  const last = yield* readKept(ref);
  const now = yield* Clock.currentTimeMillis;
  const read = yield* readBoard(ref);
  const open = last
    ? datedOnceSeen(read, last, hasAnswered ? now : undefined)
    : read;
  const store = yield* Store;
  yield* store.write(postingsFile(ref), { published: open });
  return open;
});

const orLast = (ref: BoardRef, hasAnswered: boolean) =>
  readFresh(ref, hasAnswered).pipe(
    Effect.catchIf(
      (error) => hasAnswered && !isMissing(error),
      Effect.fnUntraced(function* unanswered(failure: SourceError) {
        const last =
          (connectors[ref.ats].keepsLast ? yield* keptBySystem(ref) : null) ??
          (yield* readKept(ref));
        return last
          ? yield* usingLast(
              last,
              `${ref.ats} board ${ref.board} ${sourceFailure(failure)}; using its last jobs`
            )
          : yield* failure;
      })
    )
  );

export const Answer = Schema.Struct({ ats: Ats, answered: Schema.Boolean });

export const systemsDown = (asked: readonly (typeof Answer.Type)[]) =>
  Object.entries(Arr.groupBy(asked, ({ ats }) => ats))
    .filter(
      ([, boards]) =>
        boards.length > 1 &&
        boards.filter(({ answered }) => !answered).length > boards.length / 2
    )
    .map(([ats]) => ats);

export const openBoards = Effect.fn("openBoards")(function* openBoards(
  today: number
) {
  const store = yield* Store;
  const before = (yield* store.read(FILE, Days)) ?? {};
  const days = new Map<string, number>();
  const asked: (typeof Answer.Type)[] = [];

  const read = Effect.fn("openBoards.read")(function* read(
    name: string,
    ref: BoardRef
  ) {
    const key = `${ref.ats}/${ref.board}`;
    let answered = true;
    let day = today;
    const unanswered = (since: number) => {
      answered = false;
      day = since;
    };
    const lastAnswered = before[key] ?? GONE;
    const postings = yield* orLast(ref, lastAnswered > GONE).pipe(
      Effect.provideService(
        OnLastAnswer,
        Effect.sync(() => {
          unanswered(before[key] ?? today);
        })
      ),
      Effect.catch((error) => {
        unanswered(isMissing(error) ? GONE : lastAnswered);
        return Effect.as(warnUnread(name, ref, error), []);
      })
    );
    asked.push({ answered, ats: ref.ats });
    days.set(key, day);
    if (postings.length > 0 && today - day > SHOWN_FOR_DAYS) {
      yield* Effect.logWarning(
        `${name}: ${ref.ats} board ${ref.board} has not answered for over ${SHOWN_FOR_DAYS} days; leaving out its last jobs`
      );
      return [];
    }
    return postings;
  });

  return {
    asked,
    read,
    save: Effect.suspend(() => store.write(FILE, Object.fromEntries(days))),
  };
});

export const failIfDown = (systems: readonly string[]) =>
  systems.length === 0
    ? Effect.void
    : Effect.die(
        `Most boards on ${systems.join(", ")} did not answer. The snapshot is written, with the last jobs of each board for up to ${SHOWN_FOR_DAYS} days, but new and closed jobs there are missed. Fix: open one of the boards; if it works there, match the system's connector in apps/sync/src/ats to what it sends now, otherwise wait for the system to come back.`
      );
