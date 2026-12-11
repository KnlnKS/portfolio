import { STATUSES, isClosed } from "@portfolio/core/domain";
import type { CompanyStatus, Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { oneLine } from "@portfolio/core/text";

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
  readonly status: CompanyStatus | null;
}

export interface Portfolio {
  readonly companies: readonly PortfolioCompany[];
  readonly investor: Investor;
}

const WHOLE_SENTENCES = /^.{60,}[.!?](?=\s)/u;

const brief = (description = "") => {
  const line = oneLine(description);
  if (line.length <= DESCRIPTION) {
    return line;
  }
  const clipped = line.slice(0, DESCRIPTION + 1);
  return (
    WHOLE_SENTENCES.exec(clipped)?.[0] ??
    `${clipped.slice(0, DESCRIPTION).replace(/\s+\S*$/u, "")}…`
  );
};

const rank = (status?: CompanyStatus | null) =>
  status ? STATUSES.indexOf(status) : -1;

const ownSite = (name: string, domain: string) =>
  squash(domain).includes(squash(name)) ||
  squash(name).includes(squash(domain.split(".")[0] ?? ""));

const combine = (known: Company | undefined, next: Company): Company =>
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

export const mergeCompanies = (
  portfolios: readonly Portfolio[],
  aliases: ReadonlyMap<string, string>
): Company[] => {
  const firms = new Set(portfolios.map(({ investor }) => investor.domain));
  const byDomain = new Map<string, Company>();
  for (const { companies, investor } of portfolios) {
    for (const listed of companies) {
      const listedAt = companyDomain(listed.website);
      const domain = listedAt && (aliases.get(listedAt) ?? listedAt);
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
  const bySite = new Map<string, Company>();
  for (const company of [...byDomain.values()].toSorted(
    (a, b) => a.domain.length - b.domain.length
  )) {
    const site = `${squash(company.name)} ${company.domain.split(".").slice(-2).join(".")}`;
    bySite.set(site, combine(bySite.get(site), company));
  }

  return [...bySite.values()];
};

export const withSlugs = <
  Named extends { readonly domain: string; readonly name: string },
>(
  companies: readonly Named[]
) => {
  const taken = new Set<string>();
  return companies.map((company) => {
    const named = slugify(company.name);
    const slug = named && !taken.has(named) ? named : slugify(company.domain);
    taken.add(slug);
    return { ...company, slug };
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
