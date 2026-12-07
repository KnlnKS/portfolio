import type { Ats, Workplace } from "@portfolio/core/domain";
import type { Salary } from "@portfolio/core/salary";
import { Schema } from "effect";
import type { Effect } from "effect";
import type { HttpClient } from "effect/http";

import type { SourceError } from "../http.ts";

export interface Posting {
  readonly department: string;
  /** HTML as the ATS serves it; sanitised when the snapshot is written. */
  readonly description: string;
  readonly employment: string;
  readonly id: string;
  readonly locations: readonly string[];
  readonly postedAt: string | number | undefined;
  readonly salary: Salary | null;
  readonly title: string;
  readonly url: string;
  readonly workplace: Workplace | null;
}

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
  /**
   * Every open posting on a board. `known` holds the previous run's postings
   * by id, for the ATSs that need one request per job.
   */
  readonly postings: (
    board: string,
    known: ReadonlyMap<string, Posting>
  ) => Effect.Effect<readonly Posting[], SourceError, HttpClient.HttpClient>;
}

/** Third-party payloads omit or null fields freely. */
export const maybe = <S extends Schema.Top>(schema: S) =>
  Schema.optional(Schema.NullOr(schema));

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
