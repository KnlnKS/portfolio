import type { CompanyRow } from "@portfolio/core/domain";
import { Array as Arr } from "effect";

import type { BoardRef } from "./ats/connector.ts";
import { namedAfter } from "./ats/detect.ts";
import { squash } from "./url.ts";

interface Indexed<Job> {
  readonly company: Omit<CompanyRow, "jobs">;
  /** The board was matched by name, not seen on the company's own site. */
  readonly guessed: boolean;
  readonly jobs: readonly Job[];
  readonly ref: BoardRef | undefined;
}

/**
 * Several companies can resolve to one board: one company listed under two
 * domains, an acquired one whose site points at its buyer, or namesakes. The
 * board goes to the claimant it is named after, preferring one whose own site
 * showed the board, then the one with the most investors. Claimants of the
 * same name whose sites showed it too are that company under another domain
 * and are folded into it; the rest keep their listing, without jobs.
 */
export const settleClaims = <Job>(
  found: readonly Indexed<Job>[]
): Indexed<Job>[] =>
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
    const same = (rival: Indexed<Job>) =>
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
    return rivals.flatMap((rival): Indexed<Job>[] => {
      if (rival === owner) {
        return [{ ...rival, company: { ...rival.company, investors } }];
      }
      return same(rival) ? [] : [{ ...rival, jobs: [], ref: undefined }];
    });
  });
