import { Schema } from "effect";

import { Investor, PAGE_SIZE, STATUSES } from "./domain.ts";
import type { CompanyRow } from "./domain.ts";
import { investorMask, investorSlugs } from "./mask.ts";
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
import { foldable, lazy, markHits, tokens } from "./text.ts";

export const CompanyQuery = Schema.Struct({
  hiring: Schema.Boolean,
  investors: Schema.Array(Schema.String),
  page: Schema.Int,
  q: Schema.String,
});
export type CompanyQuery = typeof CompanyQuery.Type;

export const ALL_COMPANIES: CompanyQuery = {
  hiring: false,
  investors: [],
  page: 1,
  q: "",
};

const DirectoryMeta = Schema.Struct({ investors: Schema.Array(Investor) });

export const encodeDirectory = (
  investors: readonly Investor[],
  companies: readonly CompanyRow[]
) => {
  const rows = companies.toSorted(
    (a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name)
  );
  return encodeTable({ investors } satisfies typeof DirectoryMeta.Type, {
    description: rows.map((row) => row.description),
    domain: rows.map((row) => row.domain),
    investors: Uint32Array.from(rows, (row) =>
      investorMask(investors, row.investors)
    ),
    jobs: Uint32Array.from(rows, (row) => row.jobs),
    name: rows.map((row) => foldable(row.name)),
    slug: rows.map((row) => row.slug),
    status: Uint8Array.from(rows, ({ status }) => code(STATUSES, status)),
  });
};

export const decodeDirectory = (buffer: ArrayBuffer) => {
  const table = decodeTable(buffer, DirectoryMeta);
  const name = strings(table, "name");
  return {
    count: name.count,
    description: strings(table, "description"),
    domain: strings(table, "domain"),
    investors: u32(table, "investors"),
    jobs: u32(table, "jobs"),
    meta: table.meta,
    name,
    nameLower: lazy(() => name.text.toLowerCase()),
    slug: strings(table, "slug"),
    status: u8(table, "status"),
  };
};

type Directory = ReturnType<typeof decodeDirectory>;

const rowAt = (directory: Directory, at: number): CompanyRow => ({
  description: stringAt(directory.description, at),
  domain: stringAt(directory.domain, at),
  investors: investorSlugs(
    directory.meta.investors,
    directory.investors[at] ?? 0
  ),
  jobs: directory.jobs[at] ?? 0,
  name: stringAt(directory.name, at),
  slug: stringAt(directory.slug, at),
  status: uncode(STATUSES, directory.status[at]),
});

/** Rows are stored by open roles, so results come out most-hiring first. */
export const searchCompanies = (directory: Directory, query: CompanyQuery) => {
  const hits = tokens(query.q).map((needle) =>
    markHits(directory.nameLower(), directory.name, needle)
  );
  const investors = investorMask(directory.meta.investors, query.investors);
  const first = Math.max(0, query.page - 1) * PAGE_SIZE;
  const rows: CompanyRow[] = [];
  let total = 0;

  for (let at = 0; at < directory.count; at += 1) {
    if (query.hiring && directory.jobs[at] === 0) {
      break;
    }
    if (
      (investors !== 0 && (investors & (directory.investors[at] ?? 0)) === 0) ||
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
