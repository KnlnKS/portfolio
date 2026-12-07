import { STATUSES, isClosed } from "@portfolio/core/domain";
import type { CompanyStatus, Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";

import { ALIASES, CORRECTED_STATUSES } from "./overrides.ts";
import { companyDomain, squash } from "./url.ts";
import type { PortfolioCompany } from "./vc/connector.ts";

const DESCRIPTION = 220;

export interface Company {
  readonly description: string;
  readonly domain: string;
  readonly hints: readonly string[];
  readonly investors: readonly string[];
  readonly name: string;
  readonly slug: string;
  /** Null when no investor's site says. */
  readonly status: CompanyStatus | null;
}

export interface Portfolio {
  readonly companies: readonly PortfolioCompany[];
  readonly investor: Investor;
}

const brief = (description = "") => {
  const line = oneLine(description);
  return line.length > DESCRIPTION
    ? `${line.slice(0, DESCRIPTION).replace(/\s+\S*$/u, "")}…`
    : line;
};

const rank = (status?: CompanyStatus | null) =>
  status ? STATUSES.indexOf(status) : -1;

// Investors often link a company that was bought to its buyer's website
// (Siri to apple.com), which would mark the buyer itself as acquired.
const ownSite = (name: string, domain: string) =>
  squash(domain).includes(squash(name)) ||
  squash(name).includes(squash(domain.split(".")[0] ?? ""));

type Listing = Omit<Company, "slug">;

const combine = (known: Listing | undefined, next: Listing): Listing =>
  known
    ? {
        description: known.description || next.description,
        domain: known.domain,
        hints: [...known.hints, ...next.hints],
        investors: [...new Set([...known.investors, ...next.investors])],
        name: known.name,
        status:
          rank(next.status) > rank(known.status) ? next.status : known.status,
      }
    : next;

/**
 * One company per domain, carrying every investor that lists it. A name that
 * appears on several hosts of one site (roblox.com, corp.roblox.com) is one
 * company too, kept under the shortest.
 */
export const mergeCompanies = (portfolios: readonly Portfolio[]): Company[] => {
  const byDomain = new Map<string, Listing>();
  for (const { companies, investor } of portfolios) {
    for (const listed of companies) {
      const listedAt = companyDomain(listed.website);
      const domain = listedAt && (ALIASES[listedAt] ?? listedAt);
      const name = listed.name.trim();
      if (
        !domain ||
        !name ||
        (isClosed(listed.status) && !ownSite(name, domain))
      ) {
        continue;
      }
      byDomain.set(
        domain,
        combine(byDomain.get(domain), {
          description: brief(listed.description),
          domain,
          hints: listed.hints ?? [],
          investors: [investor.slug],
          name,
          status: listed.status ?? null,
        })
      );
    }
  }
  const bySite = new Map<string, Listing>();
  for (const company of [...byDomain.values()].toSorted(
    (a, b) => a.domain.length - b.domain.length
  )) {
    const site = `${squash(company.name)} ${company.domain.split(".").slice(-2).join(".")}`;
    bySite.set(site, combine(bySite.get(site), company));
  }

  // Slugs are handed out in domain order so they survive membership changes.
  const taken = new Set<string>();
  return [...bySite.values()]
    .toSorted((a, b) => a.domain.localeCompare(b.domain))
    .map((company) => {
      const status = CORRECTED_STATUSES[company.domain] ?? company.status;
      const named = slugify(company.name);
      const slug = named && !taken.has(named) ? named : slugify(company.domain);
      taken.add(slug);
      return { ...company, slug, status };
    });
};

/** How many companies report each status, for a connector's summary. */
export const statusCounts = (
  companies: readonly { readonly status?: CompanyStatus | undefined }[]
) =>
  Object.fromEntries(
    STATUSES.map((status) => [
      status,
      companies.filter((company) => company.status === status).length,
    ])
  );
