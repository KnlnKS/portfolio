import { Schema } from "effect";

import {
  CompanySort,
  CompanyStatus,
  Investor,
  PAGE_SIZE,
  STATUSES,
} from "./domain.ts";
import type { CompanyList, CompanyRow } from "./domain.ts";
import { countedBy, wantedIn } from "./facet.ts";
import {
  countBacked,
  investorMasks,
  investorSlugs,
  markBacked,
} from "./mask.ts";
import {
  code,
  decodeTable,
  encodeTable,
  numbers,
  stringAt,
  strings,
  uncode,
} from "./table.ts";
import { byName, foldable, foldedRows, lazy, markWords } from "./text.ts";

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
    description: rows.map((row) => rowText(row.description)),
    domain: rows.map((row) => row.domain),
    investors: investorMasks(
      investors,
      rows.map((row) => row.investors)
    ),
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
  const newestHour = numbers(table, "newestHour");
  const inOrder = (compare: (a: number, b: number) => number) =>
    lazy(() =>
      Uint32Array.from({ length: name.count }, (_, at) => at).toSorted(compare)
    );
  return {
    count: name.count,
    description: strings(table, "description"),
    domain: strings(table, "domain"),
    investors: numbers(table, "investors"),
    jobs: numbers(table, "jobs"),
    logo: numbers(table, "logo"),
    meta: table.meta,
    name,
    nameFolded: foldedRows(name),
    newestHour,
    orders: {
      name: inOrder((a, b) => byName(stringAt(name, a), stringAt(name, b))),
      newest: inOrder((a, b) => (newestHour[b] ?? 0) - (newestHour[a] ?? 0)),
    },
    slug: strings(table, "slug"),
    status: numbers(table, "status"),
  };
};

type Directory = ReturnType<typeof decodeDirectory>;

const rowAt = (directory: Directory, at: number): CompanyRow => ({
  description: stringAt(directory.description, at),
  domain: stringAt(directory.domain, at),
  investors: investorSlugs(directory.meta.investors, directory.investors, at),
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
  const words = markWords(query.q, { names: directory.nameFolded() });
  const backed = markBacked(
    directory.meta.investors,
    directory.investors,
    query.investors
  );
  const wanted = wantedIn(STATUSES, query.status);
  const inStatus = new Uint8Array(directory.count);
  const inBacked = new Uint8Array(directory.count);
  const order =
    query.sort === "jobs" ? undefined : directory.orders[query.sort]();
  const first = Math.max(0, query.page - 1) * PAGE_SIZE;
  const rows: CompanyRow[] = [];
  let total = 0;

  for (let step = 0; step < directory.count; step += 1) {
    const at = order ? (order[step] ?? 0) : step;
    if (words.some(({ names }) => names[at] === 0)) {
      continue;
    }
    inStatus[at] = wanted ? (wanted[directory.status[at] ?? 0] ?? 0) : 1;
    inBacked[at] = backed ? (backed[at] ?? 0) : 1;
    if (inStatus[at] === 1 && inBacked[at] === 1) {
      if (total >= first && rows.length < PAGE_SIZE) {
        rows.push(rowAt(directory, at));
      }
      total += 1;
    }
  }

  return {
    counts: {
      investors: countBacked(
        directory.meta.investors,
        directory.investors,
        inStatus
      ),
      status: countedBy(STATUSES, directory.status, inBacked),
    },
    rows,
    total,
  };
};
