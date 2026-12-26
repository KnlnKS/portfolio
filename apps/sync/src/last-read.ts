import { Array as Arr, Effect, Schema } from "effect";
import { HttpClient, HttpClientError } from "effect/http";

import { Posting, postingsFile } from "./ats/connector.ts";
import type { BoardRef } from "./ats/connector.ts";
import { connectors } from "./ats/registry.ts";
import { readBoard, warnUnread } from "./board.ts";
import { OnLastAnswer, isMissing, sourceFailure, usingLast } from "./http.ts";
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

const orLast = Effect.fnUntraced(function* orLast(ref: BoardRef) {
  const store = yield* Store;
  const file = postingsFile(ref);
  const { keepsLast } = connectors[ref.ats];
  const last = keepsLast
    ? keptBySystem(ref)
    : store.read(file, Schema.Array(Posting));
  return yield* readBoard(ref).pipe(
    Effect.tap((postings) =>
      keepsLast ? Effect.void : store.write(file, postings)
    ),
    Effect.catchIf(
      (error) => !isMissing(error),
      (error) =>
        Effect.flatMap(last, (postings) =>
          postings
            ? usingLast(
                postings,
                `${ref.ats} board ${ref.board} ${sourceFailure(error)}; using its last jobs`
              )
            : Effect.fail(error)
        )
    )
  );
});

export const openBoards = Effect.fn("openBoards")(function* openBoards(
  today: number
) {
  const store = yield* Store;
  const before = (yield* store.read(FILE, Days)) ?? {};
  const days = new Map<string, number>();
  const asked: { readonly answered: boolean; readonly ats: string }[] = [];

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
    const postings = yield* orLast(ref).pipe(
      Effect.provideService(
        OnLastAnswer,
        Effect.sync(() => {
          unanswered(before[key] ?? today);
        })
      ),
      Effect.catch((error) => {
        unanswered(isMissing(error) ? GONE : (before[key] ?? today));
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
    down: () =>
      Object.entries(Arr.groupBy(asked, ({ ats }) => ats))
        .filter(
          ([, boards]) =>
            boards.length > 1 &&
            boards.filter(({ answered }) => !answered).length >
              boards.length / 2
        )
        .map(([ats]) => ats),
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
