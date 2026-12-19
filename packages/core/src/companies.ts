import { Schema } from "effect";

import {
  CompanySort,
  CompanyStatus,
  Investor,
  PAGE_SIZE,
  STATUSES,
} from "./domain.ts";
import type { CompanyRow } from "./domain.ts";
import { investorMasks, investorSlugs, markBacked } from "./mask.ts";
import {
  code,
  decodeTable,
  encodeTable,
  stringAt,
  strings,
  u32,
  u8,
  uncode,
} from "./table.ts";
import { byName, foldable, lazy, markHits, tokens } from "./text.ts";

export const CompanyQuery = Schema.Struct({
  hiring: Schema.Boolean,
  investors: Schema.Array(Schema.String),
  page: Schema.Int,
  q: Schema.String,
  sort: CompanySort,
  status: Schema.Array(CompanyStatus),
  withoutInvestors: Schema.Array(Schema.String),
});
export type CompanyQuery = typeof CompanyQuery.Type;

export const ALL_COMPANIES: CompanyQuery = {
  hiring: false,
  investors: [],
  page: 1,
  q: "",
  sort: "jobs",
  status: [],
  withoutInvestors: [],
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
    logo: Uint8Array.from(rows, (row) => Number(row.logo)),
    name: rows.map((row) => foldable(row.name)),
    newestHour: Uint32Array.from(rows, (row) => row.newestHour),
    slug: rows.map((row) => row.slug),
    status: Uint8Array.from(rows, ({ status }) => code(STATUSES, status)),
  });
};

export const decodeDirectory = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, DirectoryMeta);
  const name = strings(table, "name");
  const newestHour = u32(table, "newestHour");
  const rows = lazy(() =>
    Uint32Array.from({ length: name.count }, (_, at) => at)
  );
  return {
    count: name.count,
    description: strings(table, "description"),
    domain: strings(table, "domain"),
    investors: u32(table, "investors"),
    jobs: u32(table, "jobs"),
    logo: u8(table, "logo"),
    meta: table.meta,
    name,
    nameLower: lazy(() => name.text.toLowerCase()),
    orders: {
      name: lazy(() => {
        const names = Array.from(rows(), (at) => stringAt(name, at));
        return rows().toSorted((a, b) =>
          byName(names[a] ?? "", names[b] ?? "")
        );
      }),
      newest: lazy(() =>
        rows().toSorted((a, b) => (newestHour[b] ?? 0) - (newestHour[a] ?? 0))
      ),
    },
    slug: strings(table, "slug"),
    status: u8(table, "status"),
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
  status: uncode(STATUSES, directory.status[at]),
});

export const searchCompanies = (directory: Directory, query: CompanyQuery) => {
  const hits = tokens(query.q).map((needle) =>
    markHits(directory.nameLower(), directory.name, needle)
  );
  const backed = markBacked(
    directory.meta.investors,
    directory.investors,
    query.investors
  );
  const shunned = markBacked(
    directory.meta.investors,
    directory.investors,
    query.withoutInvestors
  );
  const statuses = query.status.map((status) => code(STATUSES, status));
  const order =
    query.sort === "jobs" ? undefined : directory.orders[query.sort]();
  const first = Math.max(0, query.page - 1) * PAGE_SIZE;
  const rows: CompanyRow[] = [];
  let total = 0;

  for (let step = 0; step < directory.count; step += 1) {
    const at = order ? (order[step] ?? 0) : step;
    if (
      (query.hiring && directory.jobs[at] === 0) ||
      (statuses.length > 0 && !statuses.includes(directory.status[at] ?? 0)) ||
      (backed && backed[at] !== 1) ||
      shunned?.[at] === 1 ||
      hits.some((hit) => hit[at] !== 1)
    ) {
      continue;
    }
    if (total >= first && rows.length < PAGE_SIZE) {
      rows.push(rowAt(directory, at));
    }
    total += 1;
  }

  return { rows, total };
};
