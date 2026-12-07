import { Ats, Workplace } from "@portfolio/core/domain";
import { Salary } from "@portfolio/core/salary";
import { Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";

import type { SourceError } from "../http.ts";
import { Store } from "../store.ts";

export const BoardRef = Schema.Struct({ ats: Ats, board: Schema.String });
export type BoardRef = typeof BoardRef.Type;

export const BOARD_SLUG = String.raw`([a-z0-9][\w.-]*)`;
const DETAILS_AT_ONCE = 6;

export const Posting = Schema.Struct({
  department: Schema.String,
  /** HTML as the ATS serves it; never rendered as is. */
  description: Schema.String,
  employment: Schema.String,
  id: Schema.String,
  locations: Schema.Array(Schema.String),
  postedAt: Schema.optional(Schema.Union([Schema.String, Schema.Number])),
  salary: Schema.NullOr(Salary),
  title: Schema.String,
  url: Schema.String,
  workplace: Schema.NullOr(Workplace),
});
export type Posting = typeof Posting.Type;

export interface BoardOwner {
  readonly name: string;
  readonly website: string | undefined;
}

export interface AtsConnector {
  readonly ats: Ats;
  /** Board ids referenced by a careers page, in this connector's own encoding. */
  readonly find: (html: string) => readonly string[];
  /** Who a board belongs to. Present only where a guessed id can be verified. */
  readonly owner?: (
    board: string
  ) => Effect.Effect<
    BoardOwner | undefined,
    SourceError,
    HttpClient.HttpClient
  >;
  readonly postings: (
    board: string
  ) => Effect.Effect<
    readonly Posting[],
    SourceError,
    HttpClient.HttpClient | Store
  >;
}

export const incremental = <Item extends { readonly id: string }, R>(
  ats: Ats,
  list: (board: string) => Effect.Effect<readonly Item[], SourceError, R>,
  detail: (board: string, item: Item) => Effect.Effect<Posting, SourceError, R>
) =>
  Effect.fn(`${ats}.postings`)(function* postings(board: string) {
    const store = yield* Store;
    const file = `postings/${ats}/${encodeURIComponent(board)}.json`;
    const fetched = new Map(
      ((yield* store.read(file, Schema.Array(Posting))) ?? []).map(
        (posting) => [posting.id, posting]
      )
    );
    const open = yield* Effect.forEach(
      yield* list(board),
      (item) => {
        const posting = fetched.get(item.id);
        return posting ? Effect.succeed(posting) : detail(board, item);
      },
      { concurrency: DETAILS_AT_ONCE }
    );
    yield* store.write(file, open);
    return open;
  });

export const matches = (
  html: string,
  pattern: RegExp,
  board = (match: RegExpExecArray) => (match[1] ?? "").toLowerCase()
) => [...new Set(Array.from(html.matchAll(pattern), board))];

const PERIODS = { hour: 2080, month: 12, week: 52, year: 1 } as const;

/** Normalises a pay range to whole units per year. */
export const annual = (
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string | null | undefined,
  period: keyof typeof PERIODS = "year"
): Salary | null => {
  const high = max ?? min ?? 0;
  if (!currency || high <= 0) {
    return null;
  }
  const factor = PERIODS[period];
  return {
    currency: currency.toUpperCase(),
    max: high * factor,
    min: (min ?? high) * factor,
  };
};
