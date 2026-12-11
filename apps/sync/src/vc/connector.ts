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
import type { ConsiderBoards } from "./consider.ts";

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
    HttpClient.HttpClient | Store | ConsiderBoards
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
  acquired: "acquired",
  active: "active",
  current: "active",
  inactive: "inactive",
  ipo: "public",
  "m&a": "acquired",
  private: "active",
  public: "public",
  spac: "public",
};

export const statusOf = (word = "") => WORDS[word.trim().toLowerCase()];

const ACQUIRED = /\b(?:ac?quired|acquisition|m&a|merged)\b/iu;
const PUBLIC = /\b(?:ipo|public(?:ly)?)\b/iu;
const TICKER = /^\s*(?:[A-Z]+|Nasdaq):/u;

export const exitIn = (prose = ""): CompanyStatus | undefined =>
  (ACQUIRED.test(prose) && "acquired") ||
  ((TICKER.test(prose) || PUBLIC.test(prose)) && "public") ||
  undefined;

type Sourced<A, R> = Effect.Effect<A, SourceError, R>;

export interface Listed {
  readonly description?: string | undefined;
  readonly key: string;
  readonly name: string;
  readonly status?: CompanyStatus | undefined;
}

export const withBoard = <R1, R2>(
  listed: Sourced<readonly PortfolioCompany[], R1>,
  board: Sourced<readonly PortfolioCompany[], R2>
) =>
  Effect.zipWith(
    listed,
    board,
    (site, jobs) => {
      const byName = new Map(site.map((own) => [squash(own.name), own]));
      const paired = new Set<PortfolioCompany>();
      const joined = jobs.map((company): PortfolioCompany => {
        const own = byName.get(squash(company.name));
        if (own === undefined) {
          return company;
        }
        paired.add(own);
        return {
          ...company,
          description: own.description || company.description,
          name: own.name,
          status: own.status ?? company.status,
          website: company.website ?? own.website,
        };
      });
      return [...site.filter((own) => !paired.has(own)), ...joined];
    },
    { concurrent: true }
  );

export const linkOn = (selector: string) => (page: string) =>
  fetchText(page).pipe(
    Effect.map((html) => load(html)(selector).attr("href") || undefined)
  );

export const lookedUp = Effect.fn("lookedUp")(function* lookedUp<R1, R2>(
  firm: Investor,
  site: Sourced<readonly Listed[], R1>,
  website: (key: string) => Sourced<string | undefined, R2>
) {
  const checked = WEBSITES[firm.slug] ?? {};
  const listed = yield* site;
  const websites = yield* remembered(
    firm.slug,
    listed.map(({ key }) => key).filter((key) => !(key in checked)),
    Schema.String,
    website
  );
  return listed.map(({ key, ...company }): PortfolioCompany => ({
    ...company,
    website: checked[key] ?? websites.get(key) ?? undefined,
  }));
});
