import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import type { CheerioAPI } from "cheerio";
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

export const LISTED_STATUSES = [
  "private",
  "public",
  "inactive",
  "acquired",
] as const;
export const ListedStatus = Schema.Literals(LISTED_STATUSES);
export type ListedStatus = typeof ListedStatus.Type;

export const PortfolioCompany = Schema.Struct({
  consider: Schema.optional(ConsiderListing),
  copy: Schema.optional(Schema.Literals(["getro", "consider"])),
  description: Schema.optional(Schema.String),
  exited: Schema.optional(Schema.Boolean),
  hints: Schema.optional(Schema.Array(Schema.String)),
  name: Schema.String,
  status: Schema.optional(ListedStatus),
  website: Schema.optional(Schema.String),
});
export type PortfolioCompany = typeof PortfolioCompany.Type;

export type Firm = Omit<Investor, "logo">;

export interface VcConnector {
  readonly investor: Firm;
  readonly portfolio: Effect.Effect<
    readonly PortfolioCompany[],
    SourceError,
    HttpClient.HttpClient | Store | ConsiderBoards
  >;
}

export const investor = (name: string, url: string): Firm => {
  const domain = domainOf(url);
  if (domain === undefined) {
    throw new TypeError(
      `${name}'s address "${url}" is not a URL, so its own site could not be told from its companies'. Fix: give investor() an absolute URL.`
    );
  }
  return { domain, name, slug: slugify(name), url };
};

export const checkedByHand = (websites: Readonly<Record<string, string>>) =>
  Object.entries(websites).map(([name, website]): PortfolioCompany => ({
    name,
    website,
  }));

const FITS = { least: 40, most: 160 };
const CUT = /(?:…|\.\.\.)$/u;

export const fits = (description = "") =>
  description.length >= FITS.least &&
  description.length <= FITS.most &&
  !CUT.test(description);

export const outranks = (lower = "", higher = "") =>
  lower !== "" && (higher === "" || (fits(lower) && !fits(higher)));

export const text = (html: string) =>
  oneLine(decodeHTML(html.replaceAll(/<[^>]*>/gu, " ")));

const WORDS: Readonly<Record<string, ListedStatus>> = {
  acquired: "acquired",
  active: "private",
  current: "private",
  inactive: "inactive",
  ipo: "public",
  "m&a": "acquired",
  private: "private",
  public: "public",
  spac: "public",
};

export const statusOf = (word = "") => WORDS[word.trim().toLowerCase()];

export const stageStatus = (stage = "") =>
  stage === "" ? undefined : (statusOf(stage) ?? "private");

const ACQUIRED = /\b(?:ac?quired|acquisition|m&a|merged)\b/iu;
const PUBLIC = /\b(?:ipo|public(?:ly)?)\b/iu;
const TICKER = /^\s*(?:[A-Z]+|Nasdaq):/u;

export const exitIn = (prose = ""): ListedStatus | undefined =>
  (ACQUIRED.test(prose) && "acquired") ||
  ((TICKER.test(prose) || PUBLIC.test(prose)) && "public") ||
  undefined;

export const HINTS = 5;

export const hintsOf = (postings?: readonly { readonly url: string }[]) =>
  postings?.slice(0, HINTS).map(({ url }) => url);

type Sourced<A, R> = Effect.Effect<A, SourceError, R>;

export interface Listed {
  readonly description?: string | undefined;
  readonly exited?: boolean | undefined;
  readonly key: string;
  readonly name: string;
  readonly status?: ListedStatus | undefined;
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
        const words = outranks(company.description, own.description)
          ? company
          : own;
        return {
          ...company,
          copy: words.copy,
          description: words.description,
          name: own.name,
          status: own.status ?? company.status,
          website: company.website ?? own.website,
        };
      });
      return [...site.filter((own) => !paired.has(own)), ...joined];
    },
    { concurrent: true }
  );

export const LINKED_DATA =
  /<script type="application\/ld\+json">(.*?)<\/script>/su;

export const Profile = Schema.Struct({
  description: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  status: Schema.optional(ListedStatus),
  website: Schema.optional(Schema.String),
});
export type Profile = typeof Profile.Type;

export const profileIn =
  (link: string, about?: (page: CheerioAPI) => string | undefined) =>
  (html: string): Profile => {
    const $ = load(html);
    return {
      description: about?.($),
      website: $(link).attr("href") || undefined,
    };
  };

export const profileOn =
  (link: string, about?: (page: CheerioAPI) => string | undefined) =>
  (page: string) =>
    fetchText(page).pipe(Effect.map(profileIn(link, about)));

export const lookedUp = Effect.fn("lookedUp")(function* lookedUp<R1, R2>(
  firm: Firm,
  site: Sourced<readonly Listed[], R1>,
  profile: (key: string) => Sourced<Profile | undefined, R2>
) {
  const checked = WEBSITES[firm.slug] ?? {};
  const listed = yield* site;
  const profiles = yield* remembered(
    firm.slug,
    listed.map(({ key }) => key),
    Profile,
    profile
  );
  return listed.map(({ key, ...company }): PortfolioCompany => {
    const found = profiles.get(key);
    return {
      ...company,
      description: company.description || found?.description,
      name: found?.name ?? company.name,
      status: found?.status ?? company.status,
      website: checked[key] ?? found?.website,
    };
  });
});
