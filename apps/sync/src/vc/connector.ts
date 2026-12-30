import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";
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

export interface ConsiderListing {
  readonly board: string;
  readonly company: string;
  readonly origin: string;
}

export const LISTED_STATUSES = [
  "private",
  "public",
  "inactive",
  "acquired",
] as const;
export const ListedStatus = Schema.Literals(LISTED_STATUSES);
export type ListedStatus = typeof ListedStatus.Type;

export const Profile = Schema.Struct({
  description: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  status: Schema.optional(ListedStatus),
  website: Schema.optional(Schema.String),
});
export type Profile = typeof Profile.Type;

export interface PortfolioCompany extends Profile {
  readonly consider?: ConsiderListing | undefined;
  readonly copy?: "getro" | "consider" | undefined;
  readonly exited?: boolean | undefined;
  readonly hints?: readonly string[] | undefined;
  readonly name: string;
}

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
  return { domain, name, slug: slugify(name) };
};

export const checkedByHand = (websites: Readonly<Record<string, string>>) =>
  Effect.succeed(
    Object.entries(websites).map(([name, website]) => ({ name, website }))
  );

const FITS = { least: 40, most: 160 };
const CUT = /(?:…|\.\.\.)$/u;

const fits = (description = "") =>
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

export interface Listed extends Pick<
  PortfolioCompany,
  "description" | "exited" | "hints" | "name" | "status" | "website"
> {
  readonly key: string;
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
          ...own,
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

export const readPage = <A>(url: string, read: ($: CheerioAPI) => A) =>
  Effect.map(fetchText(url), (html) => read(load(html)));

export const cardsIn = <A>(
  html: string,
  selector: string,
  read: (card: Cheerio<Element>) => A
) => {
  const $ = load(html);
  return $<Element, string>(selector)
    .toArray()
    .map((card) => read($(card)));
};

export const cardsOn = <A>(
  url: string,
  selector: string,
  read: (card: Cheerio<Element>) => A
) => Effect.map(fetchText(url), (html) => cardsIn(html, selector, read));

export const LINKED_DATA =
  /<script type="application\/ld\+json">(.*?)<\/script>/su;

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
    listed.flatMap(({ key, website }) => (website ? [] : [key])),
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
      website: checked[key] ?? company.website ?? found?.website,
    };
  });
});
