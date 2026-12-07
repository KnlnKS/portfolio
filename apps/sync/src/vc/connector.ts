import { CompanyStatus } from "@portfolio/core/domain";
import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";
import { Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";
import { decodeHTML } from "entities";

import type { SourceError } from "../http.ts";
import { remembered } from "../store.ts";
import type { Store } from "../store.ts";
import { squash } from "../url.ts";

export const PortfolioCompany = Schema.Struct({
  description: Schema.optional(Schema.String),
  /** URLs from the investor's job board that may name the company's ATS. */
  hints: Schema.optional(Schema.Array(Schema.String)),
  name: Schema.String,
  /** As the investor's site reports it; absent when the site does not say. */
  status: Schema.optional(CompanyStatus),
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
  oneLine(decodeHTML(html.replaceAll(/<[^>]*>/gu, " ")));

/** How sites word an exit. */
export const EXITS: Readonly<Record<string, CompanyStatus>> = {
  Acquired: "acquired",
  IPO: "public",
  Public: "public",
};

/** "NYSE: DASH" and the like mean the company trades publicly. */
export const listedOn = (ticker: string): CompanyStatus | undefined =>
  /^[A-Z]+:/u.test(ticker) ? "public" : undefined;

/** Gives companies the status the investor's site lists under their name. */
const withStatus = (
  companies: readonly PortfolioCompany[],
  listed: readonly {
    readonly name: string;
    readonly status?: CompanyStatus | undefined;
  }[]
): PortfolioCompany[] => {
  const statuses = new Map(
    listed.map(({ name, status }) => [squash(name), status])
  );
  return companies.map((company) => ({
    ...company,
    status: company.status ?? statuses.get(squash(company.name)),
  }));
};

/** The site's own list plus its job board's, which says nothing of exits. */
export const withBoard = (
  listed: readonly PortfolioCompany[],
  board: readonly PortfolioCompany[]
) => withStatus([...listed, ...board], listed);

/**
 * A job board's companies plus the ones only the investor's site lists. The
 * site gives names alone and a website costs one request per company, so only
 * companies the board does not already cover are looked up.
 */
export const withSiteOnly = Effect.fn("withSiteOnly")(function* withSiteOnly<R>(
  cache: string,
  board: readonly PortfolioCompany[],
  listed: readonly {
    readonly description?: string | undefined;
    readonly key: string;
    readonly name: string;
    readonly status?: CompanyStatus | undefined;
  }[],
  website: (key: string) => Effect.Effect<string | undefined, SourceError, R>
) {
  const onBoard = new Set(board.map(({ name }) => squash(name)));
  const rest = listed.filter(({ name }) => !onBoard.has(squash(name)));
  const websites = yield* remembered(
    cache,
    rest.map(({ key }) => key),
    Schema.String,
    website
  );
  return withStatus(
    [
      ...board,
      ...rest.map(({ description, key, name }): PortfolioCompany => ({
        description,
        name,
        website: websites.get(key) ?? undefined,
      })),
    ],
    listed
  );
});
