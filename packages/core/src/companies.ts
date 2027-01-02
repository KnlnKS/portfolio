import { Schema } from "effect";

import {
  CompanySort,
  CompanyStatus,
  Investor,
  PAGE_SIZE,
  STATUSES,
} from "./domain.ts";
import type { CompanyList, CompanyRow } from "./domain.ts";
import { countsIn, oneOf, sift, tally } from "./facet.ts";
import { backedBy, investorColumns, investorsOf } from "./investors.ts";
import { listsFrom } from "./lists.ts";
import {
  code,
  decodeTable,
  encodeTable,
  numbers,
  stringAt,
  strings,
  uncode,
} from "./table.ts";
import {
  byName,
  foldable,
  foldedRows,
  latest,
  lazy,
  markWords,
} from "./text.ts";

export const CompanyQuery = Schema.Struct({
  investors: Schema.Array(Schema.String),
  page: Schema.Int,
  q: Schema.String,
  sort: CompanySort,
  status: Schema.Array(CompanyStatus),
});
export type CompanyQuery = typeof CompanyQuery.Type;

export const ALL_COMPANIES: CompanyQuery = {
  investors: [],
  page: 1,
  q: "",
  sort: "jobs",
  status: [],
};

const DirectoryMeta = Schema.Struct({ investors: Schema.Array(Investor) });

const ROW_TEXT = 200;

const rowText = (text: string) =>
  text.length <= ROW_TEXT
    ? text
    : text.slice(0, ROW_TEXT).replace(/\s+\S*$/u, "");

export interface DirectoryCompany extends CompanyRow {
  readonly newestHour: number;
}

export const encodeDirectory = (
  investors: readonly Investor[],
  companies: readonly DirectoryCompany[]
) => {
  const rows = companies.toSorted(
    (a, b) => b.jobs - a.jobs || byName(a.name, b.name)
  );
  return encodeTable({ investors } satisfies typeof DirectoryMeta.Type, {
    ...investorColumns(investors, rows),
    description: rows.map((row) => foldable(row.description)),
    domain: rows.map((row) => row.domain),
    jobs: Uint32Array.from(rows, (row) => row.jobs),
    logo: Uint32Array.from(rows, (row) => Number(row.logo)),
    name: rows.map((row) => foldable(row.name)),
    newestHour: Uint32Array.from(rows, (row) => row.newestHour),
    slug: rows.map((row) => row.slug),
    status: Uint32Array.from(rows, ({ status }) => code(STATUSES, status)),
  });
};

export const decodeDirectory = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, DirectoryMeta);
  const name = strings(table, "name");
  const description = strings(table, "description");
  const nameFolded = foldedRows(name);
  const descriptionFolded = foldedRows(description);
  const newestHour = numbers(table, "newestHour");
  const inOrder = (compare: (a: number, b: number) => number) =>
    lazy(() =>
      Uint32Array.from({ length: name.count }, (_, at) => at).toSorted(compare)
    );
  return {
    backers: listsFrom(table, "investors"),
    count: name.count,
    description,
    descriptionFolded,
    domain: strings(table, "domain"),
    jobs: numbers(table, "jobs"),
    logo: numbers(table, "logo"),
    meta: table.meta,
    name,
    nameFolded,
    newestHour,
    orders: {
      jobs: inOrder((a, b) => a - b),
      name: inOrder((a, b) => byName(stringAt(name, a), stringAt(name, b))),
      newest: inOrder((a, b) => (newestHour[b] ?? 0) - (newestHour[a] ?? 0)),
    },
    slug: strings(table, "slug"),
    status: numbers(table, "status"),
    words: latest((q: string) =>
      q
        ? markWords(q, {
            names: nameFolded(),
            descriptions: descriptionFolded(),
          })
        : []
    ),
  };
};

type Directory = ReturnType<typeof decodeDirectory>;

const rowAt = (directory: Directory, at: number): CompanyRow => ({
  description: rowText(stringAt(directory.description, at)),
  domain: stringAt(directory.domain, at),
  investors: investorsOf(directory.meta.investors, directory.backers, at),
  jobs: directory.jobs[at] ?? 0,
  logo: directory.logo[at] === 1,
  name: stringAt(directory.name, at),
  slug: stringAt(directory.slug, at),
  status: uncode(STATUSES, directory.status[at]) ?? STATUSES[0],
});

export const searchCompanies = (
  directory: Directory,
  query: CompanyQuery
): CompanyList => {
  const words = directory.words(query.q);
  const { backers, count, meta, orders } = directory;
  const facets = {
    investors: backedBy(
      orders.jobs(),
      backers,
      meta.investors,
      query.investors
    ),
    status: oneOf(directory.status, STATUSES, query.status),
  };
  const found = new Uint8Array(count);
  const without = sift(
    count,
    {
      ...facets,
      q: words.length
        ? (at) =>
            words.every(
              ({ names, descriptions }) =>
                names[at] !== 0 || descriptions[at] !== 0
            )
        : undefined,
    },
    (at) => {
      found[at] = 1;
      tally(facets.investors, at);
      tally(facets.status, at);
    }
  );
  const order = orders[query.sort === "relevance" ? "jobs" : query.sort]();
  const matches: number[] = [];
  const secondary: number[] = [];
  for (const at of order) {
    if (found[at]) {
      const byDescription =
        query.sort === "relevance" &&
        words.some(({ names }) => names[at] === 0);
      (byDescription ? secondary : matches).push(at);
    }
  }
  const ordered = secondary.length > 0 ? [...matches, ...secondary] : matches;
  const first = Math.max(0, query.page - 1) * PAGE_SIZE;
  return {
    counts: countsIn(facets),
    without,
    rows: ordered
      .slice(first, first + PAGE_SIZE)
      .map((at) => rowAt(directory, at)),
    total: ordered.length,
  };
};
