import { epochDay } from "@portfolio/core/domain";
import { DateTime, Effect, Schema } from "effect";

import { countByAts, findBoard } from "./board.ts";
import { mergeCompanies, statusCounts } from "./companies.ts";
import {
  Records,
  UNSEARCHED,
  aliasesIn,
  corrected,
  isSearchable,
} from "./records.ts";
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

export const discover = Effect.fn("discover")(function* discover() {
  const records = yield* Records;
  const today = epochDay(DateTime.toEpochMillis(yield* DateTime.now));
  const known = yield* records.read;
  const portfolios = yield* Effect.forEach(investors, portfolioOf, {
    concurrency: "unbounded",
  });
  const companies = mergeCompanies(portfolios, aliasesIn(known));
  yield* Effect.logInfo(`${companies.length} companies to look over`);

  let done = 0;
  let unanswered = 0;
  const found = yield* Effect.forEach(
    companies,
    Effect.fnUntraced(function* record(listed) {
      const previous = known.get(listed.domain);
      const override = previous?.override;
      const company = corrected(listed, override);
      const finding = isSearchable(company, override)
        ? yield* findBoard(company, previous ?? UNSEARCHED, today).pipe(
            Effect.catch(() => {
              unanswered += 1;
              return Effect.succeed(UNSEARCHED);
            })
          )
        : UNSEARCHED;
      const next: CompanyRecord = {
        ...finding,
        description: listed.description,
        investors: listed.investors,
        name: listed.name,
        override,
        status: listed.status,
      };
      yield* records.write(listed.domain, next);
      done += 1;
      if (done % PROGRESS_EVERY === 0) {
        yield* Effect.logInfo(`${done} / ${companies.length} companies`);
      }
      return next;
    }),
    { concurrency: COMPANIES_AT_ONCE }
  );

  const current = new Set(companies.map(({ domain }) => domain));
  const unlisted = [...known].filter(([domain]) => !current.has(domain));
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
