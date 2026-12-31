import { hash32, slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";

import { companyDomain, squash } from "./url.ts";
import { LISTED_STATUSES, exitIn, outranks } from "./vc/connector.ts";
import type {
  ConsiderListing,
  Firm,
  ListedStatus,
  PortfolioCompany,
} from "./vc/connector.ts";

export const OWN_SITE = "site";

export const DESCRIBED_BEST_BY = [
  "menlo-ventures",
  "redpoint",
  "amplify-partners",
  "a16z",
  "founders-fund",
  "bessemer",
  "lux-capital",
  "sequoia",
  "salesforce-ventures",
  "union-square-ventures",
  "index-ventures",
  "battery-ventures",
  "scale-venture-partners",
  "radical-ventures",
  "general-catalyst",
  "insight-partners",
  "iconiq",
  "norwest",
  "accel",
  "craft-ventures",
  "ivp",
  "bain-capital-ventures",
  "felicis",
  "y-combinator",
  "sapphire-ventures",
  "greylock",
  "south-park-commons",
  "kleiner-perkins",
  "khosla-ventures",
  "obvious-ventures",
  "lightspeed",
  "8vc",
  "getro",
  OWN_SITE,
  "consider",
];

const UNRANKED = DESCRIBED_BEST_BY.indexOf("getro") - 0.5;
const INVISIBLE = /[\u200B-\u200D\uFEFF]/gu;

interface About {
  readonly by: string;
  readonly rank: number;
  readonly text: string;
}

export const aboutOf = (by: string, writer: string, text = ""): About => {
  const rank = DESCRIBED_BEST_BY.indexOf(writer);
  return {
    by,
    rank: rank === -1 ? UNRANKED : rank,
    text: oneLine(text.replaceAll(INVISIBLE, "")),
  };
};

export const better = (one: About, other: About) => {
  const [higher, lower] = one.rank <= other.rank ? [one, other] : [other, one];
  return outranks(lower.text, higher.text) ? lower : higher;
};

export interface Company {
  readonly about: About;
  readonly consider: readonly ConsiderListing[];
  readonly domain: string;
  readonly hints: readonly string[];
  readonly investors: readonly string[];
  readonly name: string;
  readonly names: readonly string[];
  readonly status: ListedStatus | null;
}

export interface Portfolio {
  readonly companies: readonly PortfolioCompany[];
  readonly investor: Firm;
}

const rank = (status?: ListedStatus | null) =>
  status ? LISTED_STATUSES.indexOf(status) : -1;

const hasExited = (status: ListedStatus | null) =>
  status === "acquired" || status === "inactive";

const ownSite = (name: string, domain: string) =>
  squash(domain).includes(squash(name)) ||
  squash(name).includes(squash(domain.split(".")[0] ?? ""));

export const isOnOwnSite = ({
  domain,
  names,
}: Pick<Company, "domain" | "names">) =>
  names.some((name) => ownSite(name, domain));

const NOTE = /^(.+?)\s*\((.+)\)$/u;
const RENAMED =
  /^(?:formerly|previously|prev|prior|was|is now|[af]\.?k\.?a\.?|dba)\b\W*(\w.*)/iu;

const LEGAL_FORM = /(?:,?\s+(?:inc|llc|ltd|pte|plc|gmbh|pbc)\.?)+$/iu;

const asListed = (listed: PortfolioCompany) => {
  const named = listed.name.trim();
  const [, titled = named, note = ""] = NOTE.exec(named) ?? [];
  const name = titled.replace(LEGAL_FORM, "");
  const [, renamed] = RENAMED.exec(note) ?? [];
  return {
    name,
    names: renamed ? [name, renamed] : [name],
    status: listed.status ?? exitIn(note) ?? null,
  };
};

const combine = (known: Company | undefined, next: Company): Company =>
  known
    ? {
        about: better(known.about, next.about),
        consider: [...known.consider, ...next.consider],
        domain: known.domain,
        hints: [...known.hints, ...next.hints],
        investors: [...new Set([...known.investors, ...next.investors])],
        name: known.name,
        names: [...new Set([...known.names, ...next.names])],
        status:
          rank(next.status) > rank(known.status) ? next.status : known.status,
      }
    : next;

export const mergeCompanies = (
  portfolios: readonly Portfolio[],
  aliases: ReadonlyMap<string, string>,
  notBackedBy: ReadonlyMap<string, readonly string[]> = new Map()
): Company[] => {
  const firms = new Set(portfolios.map(({ investor }) => investor.domain));
  const byDomain = new Map<string, Company>();
  for (const { companies, investor } of portfolios) {
    for (const listed of companies) {
      const listedAt = companyDomain(listed.website);
      if (!listedAt) {
        continue;
      }
      const domain = aliases.get(listedAt) ?? listedAt;
      const { name, names, status } = asListed(listed);
      if (
        firms.has(domain) ||
        !name ||
        notBackedBy.get(domain)?.includes(investor.slug) ||
        ((listed.exited || hasExited(status)) &&
          ![domain, listedAt].some((site) =>
            isOnOwnSite({ domain: site, names })
          ))
      ) {
        continue;
      }
      byDomain.set(
        domain,
        combine(byDomain.get(domain), {
          about: aboutOf(
            investor.slug,
            listed.copy ?? investor.slug,
            listed.description
          ),
          consider: listed.consider ? [listed.consider] : [],
          domain,
          hints: listed.hints ?? [],
          investors: [investor.slug],
          name,
          names,
          status,
        })
      );
    }
  }
  const bySite = new Map<string, Company>();
  for (const company of [...byDomain.values()].toSorted(
    (a, b) => a.domain.length - b.domain.length
  )) {
    const site = `${squash(company.name)} ${company.domain.split(".").slice(-2).join(".")}`;
    bySite.set(site, combine(bySite.get(site), company));
  }

  return [...bySite.values()];
};

const SEPARATOR = /\s[-–—·•]\s|[|:()]/u;

export const hasMovedTo = ({ domain, names }: Company, landsOn: string) =>
  landsOn !== domain &&
  landsOn.split(".").length === 2 &&
  names.some((name) => ownSite(name, landsOn));

export const namedAsOnHomepage = (company: Company, title: string): Company => {
  const parts = title.split(SEPARATOR).map(squash).filter(Boolean);
  const [name = company.name] = company.names
    .map((named) => ({ at: parts.indexOf(squash(named)), named }))
    .filter(({ at }) => at !== -1)
    .toSorted((a, b) => a.at - b.at)
    .map(({ named }) => named);
  return { ...company, name };
};

export const withSlugs = <
  Named extends {
    readonly domain: string;
    readonly name: string;
    readonly slug: string | null;
  },
>(
  companies: readonly Named[],
  held: Iterable<string> = []
) => {
  const taken = new Set([
    ...held,
    ...companies.flatMap(({ slug }) => slug ?? []),
  ]);
  return companies.map((company) => {
    const byDomain = slugify(company.domain);
    const slug =
      company.slug ??
      [slugify(company.name), byDomain].find(
        (wanted) => wanted && !taken.has(wanted)
      ) ??
      `${byDomain}-${hash32(company.domain)}`;
    taken.add(slug);
    return { ...company, slug };
  });
};

export const statusCounts = (
  companies: readonly { readonly status?: ListedStatus | undefined }[]
) =>
  Object.fromEntries(
    LISTED_STATUSES.map((status) => [
      status,
      companies.filter((company) => company.status === status).length,
    ])
  );
