import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { Schema } from "effect";
import type { Effect } from "effect";
import type { HttpClient } from "effect/http";
import { decodeHTML } from "entities";

import type { SourceError } from "../http.ts";
import type { Store } from "../store.ts";

export const PortfolioCompany = Schema.Struct({
  description: Schema.optional(Schema.String),
  /** URLs from the investor's job board that may name the company's ATS. */
  hints: Schema.optional(Schema.Array(Schema.String)),
  name: Schema.String,
  /** A URL or bare domain. Companies without one cannot be indexed. */
  website: Schema.optional(Schema.String),
});
export type PortfolioCompany = typeof PortfolioCompany.Type;

export interface VcConnector {
  readonly investor: Investor;
  readonly portfolio: Effect.Effect<
    readonly PortfolioCompany[],
    SourceError,
    HttpClient.HttpClient | Store
  >;
}

export const investor = (name: string, url: string): Investor => ({
  name,
  slug: slugify(name),
  url,
});

/** The readable text of an HTML fragment. */
export const text = (html: string) =>
  decodeHTML(html.replaceAll(/<[^>]*>/gu, " "))
    .replaceAll(/\s+/gu, " ")
    .trim();
