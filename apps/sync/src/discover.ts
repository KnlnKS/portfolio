import { epochDay } from "@portfolio/core/domain";
import { DateTime, Effect, Schema } from "effect";

import { countByAts, findBoard } from "./board.ts";
import { mergeCompanies, statusCounts } from "./companies.ts";
import { Records } from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { Store } from "./store.ts";
import { PortfolioCompany } from "./vc/connector.ts";
import type { VcConnector } from "./vc/connector.ts";
import { investors } from "./vc/registry.ts";

const COMPANIES_AT_ONCE = 256;
const PROGRESS_EVERY = 500;

const portfolioOf = Effect.fn("portfolioOf")(function* portfolioOf({
  investor,
  portfolio,
}: VcConnector) {
  const store = yield* Store;
  const file = `portfolios/${investor.slug}.json`;
  const companies = yield* portfolio.pipe(
    Effect.tap((fresh) => store.write(file, fresh)),
    Effect.catch((error) =>
      Effect.logWarning(
        `${investor.name} failed, using its last list`,
        error
      ).pipe(
        Effect.andThen(store.read(file, Schema.Array(PortfolioCompany))),
        Effect.map((last) => last ?? [])
      )
    )
  );
  yield* Effect.logInfo(
    `${investor.name}: ${companies.length} companies`,
    statusCounts(companies)
  );
  return { companies, investor };
});

const aliasesOf = (records: ReadonlyMap<string, CompanyRecord>) =>
  new Map(
    [...records].flatMap(([domain, { override }]) =>
      (override?.aliases ?? []).map((alias) => [alias, domain] as const)
    )
  );

export const discover = Effect.fn("discover")(function* discover() {
  const records = yield* Records;
  const today = epochDay(DateTime.toEpochMillis(yield* DateTime.now));
  const known = yield* records.read;
  const portfolios = yield* Effect.forEach(investors, portfolioOf, {
    concurrency: "unbounded",
  });
  const companies = mergeCompanies(portfolios, aliasesOf(known));
  yield* Effect.logInfo(`${companies.length} companies to look over`);

  let done = 0;
  let unanswered = 0;
  const found = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* record(company) {
      const previous = known.get(company.domain);
      const finding = yield* findBoard(company, previous, today);
      if (finding === null) {
        unanswered += 1;
      }
      const next: CompanyRecord = {
        ...finding,
        description: company.description || undefined,
        investors: company.investors,
        name: company.name,
        override: previous?.override,
        status: company.status ?? undefined,
      };
      yield* records.write(company.domain, next);
      done += 1;
      if (done % PROGRESS_EVERY === 0) {
        yield* Effect.logInfo(`${done} / ${companies.length} companies`);
      }
      return next;
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );

  const listed = new Set(companies.map(({ domain }) => domain));
  const unlisted = [...known].filter(([domain]) => !listed.has(domain));
  yield* Effect.forEach(
    unlisted,
    ([domain, record]) =>
      record.override
        ? records.write(domain, { ...record, investors: [] })
        : records.remove(domain),
    { concurrency: COMPANIES_AT_ONCE, discard: true }
  );

  if (unanswered > 0) {
    yield* Effect.logWarning(
      `${unanswered} companies got no answer about their board; looking again next run`
    );
  }
  yield* Effect.logInfo(
    `${found.length} companies recorded, ${unlisted.length} no longer listed`,
    countByAts(found.map(({ board }) => board))
  );
});
