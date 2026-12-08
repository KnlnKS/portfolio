import { CompanyStatus } from "@portfolio/core/domain";
import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Effect, Schema } from "effect";
import type { HttpClient } from "effect/http";
import { decodeHTML } from "entities";

import { fetchText } from "../http.ts";
import type { SourceError } from "../http.ts";
import { WEBSITES } from "../overrides.ts";
import { remembered } from "../store.ts";
import type { Store } from "../store.ts";
import { domainOf, squash } from "../url.ts";

export const ConsiderListing = Schema.Struct({
  board: Schema.String,
  company: Schema.String,
  origin: Schema.String,
});
export type ConsiderListing = typeof ConsiderListing.Type;

export const PortfolioCompany = Schema.Struct({
  consider: Schema.optional(ConsiderListing),
  description: Schema.optional(Schema.String),
  hints: Schema.optional(Schema.Array(Schema.String)),
  name: Schema.String,
  status: Schema.optional(CompanyStatus),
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

export const investor = (name: string, url: string): Investor => {
  const domain = domainOf(url);
  if (domain === undefined) {
    throw new TypeError(
      `${name}'s address "${url}" is not a URL, so its own site could not be told from its companies'. Fix: give investor() an absolute URL.`
    );
  }
  return { domain, name, slug: slugify(name), url };
};

export const text = (html: string) =>
  oneLine(decodeHTML(html.replaceAll(/<[^>]*>/gu, " ")));

export const aside = (name: string) => {
  const [, title = name, note = ""] = /^(.+?)\s*\((.+)\)$/u.exec(name) ?? [];
  return { name: title, note };
};

const WORDS: Readonly<Record<string, CompanyStatus>> = {
  acquired: "exited",
  active: "active",
  current: "active",
  exit: "exited",
  exited: "exited",
  exits: "exited",
  inactive: "inactive",
  ipo: "exited",
  "m&a": "exited",
  private: "active",
  public: "exited",
  spac: "exited",
};

export const statusOf = (word = "") => WORDS[word.trim().toLowerCase()];

const TICKER = /^\s*[A-Z]+:/u;
const EXIT =
  /\b(?:ac?quired|acquisition|exited|ipo|m&a|merged|public(?:ly)?|sold)\b/iu;

export const exitIn = (prose = ""): CompanyStatus | undefined =>
  TICKER.test(prose) || EXIT.test(prose) ? "exited" : undefined;

type Sourced<A, R> = Effect.Effect<A, SourceError, R>;

export interface Listed {
  readonly description?: string | undefined;
  readonly key: string;
  readonly name: string;
  readonly status?: CompanyStatus | undefined;
}

const statusesOf = (listed: readonly Omit<Listed, "key">[]) =>
  new Map(listed.map(({ name, status }) => [squash(name), status]));

const withStatuses = (
  board: readonly PortfolioCompany[],
  statuses: ReadonlyMap<string, CompanyStatus | undefined>
) =>
  board.map((company) => ({
    ...company,
    status: company.status ?? statuses.get(squash(company.name)),
  }));

export const withBoard = <R1, R2>(
  listed: Sourced<readonly PortfolioCompany[], R1>,
  board: Sourced<readonly PortfolioCompany[], R2>
) =>
  Effect.zipWith(
    listed,
    board,
    (site, jobs) => [...site, ...withStatuses(jobs, statusesOf(site))],
    { concurrent: true }
  );

export const linkOn = (selector: string) => (page: string) =>
  fetchText(page).pipe(
    Effect.map((html) => load(html)(selector).attr("href") || undefined)
  );

export const siteOnly = <R1, R2, R3 = never>(
  name: string,
  url: string,
  source: {
    readonly board?: Sourced<readonly PortfolioCompany[], R3>;
    readonly listed: Sourced<readonly Listed[], R1>;
    readonly website: (key: string) => Sourced<string | undefined, R2>;
  }
) => {
  const firm = investor(name, url);
  const checked = WEBSITES[firm.slug] ?? {};
  return {
    investor: firm,
    portfolio: Effect.gen(function* portfolio() {
      const [listed, board] = yield* Effect.all(
        [source.listed, source.board ?? Effect.succeed([])],
        { concurrency: "unbounded" }
      );
      const onBoard = new Set(board.map((company) => squash(company.name)));
      const rest = listed.filter(
        (company) => !onBoard.has(squash(company.name))
      );
      const websites = yield* remembered(
        firm.slug,
        rest.map(({ key }) => key).filter((key) => !(key in checked)),
        Schema.String,
        source.website
      );
      return [
        ...withStatuses(board, statusesOf(listed)),
        ...rest.map(({ key, ...company }): PortfolioCompany => ({
          ...company,
          website: checked[key] ?? websites.get(key) ?? undefined,
        })),
      ];
    }),
  };
};
