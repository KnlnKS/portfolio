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

const ownersOf = <Job extends { readonly url: string }, Company extends Listed>(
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

const requisition = (url: string) => /_(JR\d+)(?:-\d+)?$/iu.exec(url)?.[1];

export const settleClaims = <
  Job extends { readonly url: string },
  Company extends Listed,
>(
  found: readonly Indexed<Job, Company>[]
) => {
  const owners = ownersOf(found);
  const tenants = Map.groupBy(
    owners.filter(({ ref }) => ref.ats === "workday"),
    ({ ref }) => ref.board.slice(0, ref.board.lastIndexOf("/"))
  );
  const claimed = new Map<string, Set<string>>();
  for (const sites of tenants.values()) {
    if (sites.length < 2) {
      continue;
    }
    const ids = new Set<string>();
    for (const { ref, company, jobs } of sites) {
      const site = ref.board.slice(ref.board.lastIndexOf("/") + 1);
      if (!namedAfter({ ...ref, board: site }, company)) {
        claimed.set(ref.board, ids);
        continue;
      }
      for (const { url } of jobs) {
        const id = requisition(url);
        if (id) {
          ids.add(id);
        }
      }
    }
  }
  return owners.flatMap((owner) => {
    const ids = claimed.get(owner.ref.board);
    if (!ids?.size) {
      return [owner];
    }
    const jobs = owner.jobs.filter(
      ({ url }) => !ids.has(requisition(url) ?? "")
    );
    return jobs.length ? [{ ...owner, jobs }] : [];
  });
};
