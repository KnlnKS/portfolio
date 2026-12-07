import type { Investor } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";

import { companyDomain } from "./url.ts";
import type { PortfolioCompany } from "./vc/connector.ts";

const DESCRIPTION = 220;

export interface Company {
  readonly description: string;
  readonly domain: string;
  readonly hints: readonly string[];
  readonly investors: readonly string[];
  readonly name: string;
  readonly slug: string;
}

export interface Portfolio {
  readonly companies: readonly PortfolioCompany[];
  readonly investor: Investor;
}

const brief = (description = "") => {
  const line = description.replaceAll(/\s+/gu, " ").trim();
  return line.length > DESCRIPTION
    ? `${line.slice(0, DESCRIPTION).replace(/\s+\S*$/u, "")}…`
    : line;
};

/** One company per domain, carrying every investor that lists it. */
export const mergeCompanies = (portfolios: readonly Portfolio[]): Company[] => {
  const byDomain = new Map<string, Omit<Company, "slug">>();
  for (const { companies, investor } of portfolios) {
    for (const listed of companies) {
      const domain = companyDomain(listed.website);
      const name = listed.name.trim();
      if (!domain || !name) {
        continue;
      }
      const known = byDomain.get(domain);
      byDomain.set(domain, {
        description: known?.description || brief(listed.description),
        domain,
        hints: [...(known?.hints ?? []), ...(listed.hints ?? [])],
        investors: [...new Set([...(known?.investors ?? []), investor.slug])],
        name: known?.name ?? name,
      });
    }
  }

  // Slugs are handed out in domain order so they survive membership changes.
  const taken = new Set<string>();
  return [...byDomain.values()]
    .toSorted((a, b) => a.domain.localeCompare(b.domain))
    .map((company) => {
      const named = slugify(company.name);
      const slug = named && !taken.has(named) ? named : slugify(company.domain);
      taken.add(slug);
      return { ...company, slug };
    });
};
