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

export const investor = (name: string, url: string): Investor => ({
  domain: domainOf(url) ?? "",
  name,
  slug: slugify(name),
  url,
});

export const text = (html: string) =>
  oneLine(decodeHTML(html.replaceAll(/<[^>]*>/gu, " ")));

export const aside = (name: string) => {
  const [, title = name, note = ""] = /^(.+?)\s*\((.+)\)$/u.exec(name) ?? [];
  return { name: title, note };
};

const NAMED: Readonly<Record<string, CompanyStatus>> = {
  active: "active",
  current: "active",
  inactive: "inactive",
  private: "active",
};
const TICKER = /^[A-Z]+:/u;
const EXIT =
  /\b(?:ac?quired|acquisition|exit(?:ed|s)?|ipo|m&a|merged|public(?:ly)?|sold|spac)\b/iu;

export const statusOf = (
  said: string | null | undefined
): CompanyStatus | undefined => {
  const words = said?.trim() ?? "";
  return (
    NAMED[words.toLowerCase()] ??
    (TICKER.test(words) || EXIT.test(words) ? "exited" : undefined)
  );
};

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

export const withBoard = (
  listed: readonly PortfolioCompany[],
  board: readonly PortfolioCompany[]
) => withStatus([...listed, ...board], listed);

export const linkOn = (selector: string) => (page: string) =>
  fetchText(page).pipe(Effect.map((html) => load(html)(selector).attr("href")));

export const withSiteOnly = Effect.fn("withSiteOnly")(function* withSiteOnly<R>(
  slug: string,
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
  const checked = WEBSITES[slug] ?? {};
  const websites = yield* remembered(
    slug,
    rest.map(({ key }) => key).filter((key) => !(key in checked)),
    Schema.String,
    website
  );
  return withStatus(
    [
      ...board,
      ...rest.map(({ description, key, name }): PortfolioCompany => ({
        description,
        name,
        website: checked[key] ?? websites.get(key) ?? undefined,
      })),
    ],
    listed
  );
});
