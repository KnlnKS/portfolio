import { STATUSES, isClosed } from "@portfolio/core/domain";
import type { CompanyStatus, Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";

import { ALIASES, CORRECTED_STATUSES } from "./overrides.ts";
import { companyDomain, squash } from "./url.ts";
import type { ConsiderListing, PortfolioCompany } from "./vc/connector.ts";

const DESCRIPTION = 220;

export interface Company {
  readonly consider: readonly ConsiderListing[];
  readonly description: string;
  readonly domain: string;
  readonly hints: readonly string[];
  readonly investors: readonly string[];
  readonly name: string;
  readonly slug: string;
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

const ownSite = (name: string, domain: string) =>
  squash(domain).includes(squash(name)) ||
  squash(name).includes(squash(domain.split(".")[0] ?? ""));

type Listing = Omit<Company, "slug">;

const combine = (known: Listing | undefined, next: Listing): Listing =>
  known
    ? {
        consider: [...known.consider, ...next.consider],
        description: known.description || next.description,
        domain: known.domain,
        hints: [...known.hints, ...next.hints],
        investors: [...new Set([...known.investors, ...next.investors])],
        name: known.name,
        status:
          rank(next.status) > rank(known.status) ? next.status : known.status,
      }
    : next;

export const mergeCompanies = (portfolios: readonly Portfolio[]): Company[] => {
  const firms = new Set(
    portfolios.map(({ investor }) => companyDomain(investor.url))
  );
  const byDomain = new Map<string, Listing>();
  for (const { companies, investor } of portfolios) {
    for (const listed of companies) {
      const listedAt = companyDomain(listed.website);
      const domain = listedAt && (ALIASES[listedAt] ?? listedAt);
      const name = listed.name.trim();
      if (
        !domain ||
        firms.has(domain) ||
        !name ||
        (isClosed(listed.status) && !ownSite(name, domain))
      ) {
        continue;
      }
      byDomain.set(
        domain,
        combine(byDomain.get(domain), {
          consider: listed.consider ? [listed.consider] : [],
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

export const statusCounts = (
  companies: readonly { readonly status?: CompanyStatus | undefined }[]
) =>
  Object.fromEntries(
    STATUSES.map((status) => [
      status,
      companies.filter((company) => company.status === status).length,
    ])
  );
