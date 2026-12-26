import type { Investor } from "./domain.ts";
import { inLists } from "./facet.ts";
import { holding, listColumns, membersOf } from "./lists.ts";
import type { Lists } from "./lists.ts";

type Firms = readonly Pick<Investor, "slug">[];

export const investorColumns = (
  firms: Firms,
  rows: readonly { readonly investors: readonly string[] }[]
) =>
  listColumns(
    "investors",
    rows.map(({ investors }) =>
      firms.flatMap(({ slug }, at) => (investors.includes(slug) ? [at] : []))
    )
  );

export const investorsOf = (firms: Firms, backers: Lists, row: number) =>
  Array.from(membersOf(backers, row), (at) => firms[at]?.slug ?? "");

export const backedBy = (
  codes: ArrayLike<number>,
  backers: Lists,
  firms: Firms,
  slugs: readonly string[]
) => {
  const picked = firms.map(({ slug }) => Number(slugs.includes(slug)));
  return inLists(
    codes,
    backers,
    firms,
    picked.includes(1) ? holding(backers, picked) : undefined
  );
};
