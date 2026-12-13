import { Array, Number, Order, Schema } from "effect";

import { Counts, Investor, STATUSES } from "./domain.ts";
import type { CompanyRow, CompanyStatus, INVESTOR_SORTS } from "./domain.ts";
import { code } from "./table.ts";
import { tokens } from "./text.ts";

export const Backer = Schema.Struct({
  ...Investor.fields,
  companies: Counts,
  jobs: Counts,
});

export interface InvestorQuery {
  readonly q: string;
  readonly sort: (typeof INVESTOR_SORTS)[number];
  readonly status: readonly CompanyStatus[];
}

export const ALL_INVESTORS: InvestorQuery = { q: "", sort: "name", status: [] };

type Backed = Pick<CompanyRow, "investors" | "jobs" | "status">;

export const countByStatus = (rows: readonly Backed[]) => {
  const companies = [null, ...STATUSES].map(() => 0);
  const jobs = [...companies];
  for (const row of rows) {
    const at = code(STATUSES, row.status);
    companies[at] = (companies[at] ?? 0) + 1;
    jobs[at] = (jobs[at] ?? 0) + row.jobs;
  }
  return { companies, jobs };
};

export const backers = (
  investors: readonly Investor[],
  rows: readonly Backed[]
) =>
  investors.map((investor) => ({
    ...investor,
    ...countByStatus(
      rows.filter((row) => row.investors.includes(investor.slug))
    ),
  }));

export const countIn = (
  counts: readonly number[],
  statuses: readonly CompanyStatus[]
) =>
  Number.sumAll(
    statuses.length === 0
      ? counts
      : counts.filter((_, at) =>
          statuses.some((status) => code(STATUSES, status) === at)
        )
  );

interface InvestorRow extends Investor {
  readonly companies: number;
  readonly jobs: number;
}

const byName = Order.mapInput(Order.String, ({ name }: InvestorRow) =>
  name.toLowerCase()
);

const ORDERS = {
  companies: Order.combine(
    Order.mapInput(
      Order.flip(Order.Number),
      ({ companies }: InvestorRow) => companies
    ),
    byName
  ),
  name: byName,
};

export const searchInvestors = (
  investors: readonly (typeof Backer.Type)[],
  query: InvestorQuery
) => {
  const needles = tokens(query.q);
  return Array.sort(
    investors.flatMap(({ companies, jobs, ...investor }): InvestorRow[] => {
      const name = investor.name.toLowerCase();
      const backed = countIn(companies, query.status);
      return (query.status.length > 0 && backed === 0) ||
        needles.some((needle) => !name.includes(needle))
        ? []
        : [
            {
              ...investor,
              companies: backed,
              jobs: countIn(jobs, query.status),
            },
          ];
    }),
    ORDERS[query.sort]
  );
};
