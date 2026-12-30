import type { CompanyRow } from "@portfolio/core/domain";
import { Array as Arr } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { namedAfter } from "./ats/detect.ts";
import { isWithin, squash } from "./url.ts";

export type Listed = Omit<CompanyRow, "jobs" | "logo">;

interface Indexed<Job, Company extends Listed> {
  readonly company: Company;
  readonly guessed: boolean;
  readonly jobs: readonly Job[];
  readonly part: string;
  readonly ref: BoardRef;
}

const linksTo = (
  jobs: readonly { readonly url: string }[],
  { domain }: Listed
) => jobs.some(({ url }) => isWithin(url, domain));

export const settleClaims = <
  Job extends { readonly url: string },
  Company extends Listed,
>(
  found: readonly Indexed<Job, Company>[]
): Indexed<Job, Company>[] =>
  Object.values(
    Arr.groupBy(found, ({ part, ref }) => `${ref.ats}:${ref.board}:${part}`)
  ).flatMap((rivals) => {
    const [{ ref }] = rivals;
    if (rivals.length === 1) {
      return rivals;
    }
    const [owner] = rivals
      .filter(({ company }) => namedAfter(ref, company))
      .toSorted(
        (a, b) =>
          Number(linksTo(b.jobs, b.company)) -
            Number(linksTo(a.jobs, a.company)) ||
          Number(a.guessed) - Number(b.guessed) ||
          b.company.investors.length - a.company.investors.length
      );
    if (!owner) {
      return [];
    }
    const same = (rival: Indexed<Job, Company>) =>
      rival === owner ||
      (!owner.guessed &&
        !rival.guessed &&
        squash(rival.company.name) === squash(owner.company.name));
    const investors = [
      ...new Set(
        rivals.filter(same).flatMap(({ company }) => company.investors)
      ),
    ];
    return [{ ...owner, company: { ...owner.company, investors } }];
  });
