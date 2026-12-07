import { Workplace } from "@portfolio/core/domain";
import type { Ats } from "@portfolio/core/domain";
import { Salary } from "@portfolio/core/salary";
import { Schema } from "effect";
import type { Effect } from "effect";
import type { HttpClient } from "effect/http";

import type { SourceError } from "../http.ts";

export const Posting = Schema.Struct({
  department: Schema.String,
  /** HTML as the ATS serves it; sanitised when the snapshot is written. */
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
  /** Set where postings cost one request each, so runs reuse the last one's. */
  readonly perJob?: true;
  /** Every open posting on a board; `known` is the last run's, by id. */
  readonly postings: (
    board: string,
    known: ReadonlyMap<string, Posting>
  ) => Effect.Effect<readonly Posting[], SourceError, HttpClient.HttpClient>;
}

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
