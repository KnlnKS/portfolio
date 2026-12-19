import type { CompanyRow } from "@portfolio/core/domain";
import { Array as Arr } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { namedAfter } from "./ats/detect.ts";
import { squash } from "./url.ts";

export type Listed = Omit<CompanyRow, "jobs" | "logo">;

interface Indexed<Job, Company extends Listed> {
  readonly company: Company;
  readonly guessed: boolean;
  readonly jobs: readonly Job[];
  readonly ref: BoardRef | null;
}

export const settleClaims = <Job, Company extends Listed>(
  found: readonly Indexed<Job, Company>[]
): Indexed<Job, Company>[] =>
  Object.values(
    Arr.groupBy(found, ({ company, ref }) =>
      ref ? `${ref.ats}:${ref.board}` : company.domain
    )
  ).flatMap((rivals) => {
    const [{ ref }] = rivals;
    if (!ref || rivals.length === 1) {
      return rivals;
    }
    const [owner] = rivals
      .filter(({ company }) => namedAfter(ref, company))
      .toSorted(
        (a, b) =>
          Number(a.guessed) - Number(b.guessed) ||
          b.company.investors.length - a.company.investors.length
      );
    const same = (rival: Indexed<Job, Company>) =>
      rival === owner ||
      (owner !== undefined &&
        !owner.guessed &&
        !rival.guessed &&
        squash(rival.company.name) === squash(owner.company.name));
    const investors = [
      ...new Set(
        rivals.filter(same).flatMap(({ company }) => company.investors)
      ),
    ];
    return rivals.flatMap((rival): Indexed<Job, Company>[] => {
      if (rival === owner) {
        return [{ ...rival, company: { ...rival.company, investors } }];
      }
      return same(rival) ? [] : [{ ...rival, jobs: [], ref: null }];
    });
  });
