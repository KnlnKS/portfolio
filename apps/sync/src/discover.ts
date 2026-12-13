import { epochDay } from "@portfolio/core/domain";
import { DateTime, Effect } from "effect";

import { COMPANIES_AT_ONCE, countByAts, findBoard } from "./board.ts";
import { mergeCompanies, statusCounts } from "./companies.ts";
import {
  Records,
  UNSEARCHED,
  aliasesIn,
  corrected,
  isSearchable,
} from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import type { PortfolioCompany, VcConnector } from "./vc/connector.ts";
import { investors } from "./vc/registry.ts";

const PROGRESS_EVERY = 500;

const recordedFor = (
  slug: string,
  known: ReadonlyMap<string, CompanyRecord>
): PortfolioCompany[] =>
  [...known]
    .filter(([, { investors: listing }]) => listing.includes(slug))
    .map(([domain, { describedBy, description, name, status }]) => ({
      description: describedBy === slug ? description : undefined,
      name,
      status: status ?? undefined,
      website: domain,
    }));

const portfolioOf = Effect.fn("portfolioOf")(function* portfolioOf(
  { investor, portfolio }: VcConnector,
  known: ReadonlyMap<string, CompanyRecord>
) {
  const companies = yield* portfolio.pipe(
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning(
          `${investor.name} failed, keeping the companies recorded for it`,
          error
        ),
        recordedFor(investor.slug, known)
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
  const portfolios = yield* Effect.forEach(
    investors,
    (connector) => portfolioOf(connector, known),
    { concurrency: "unbounded" }
  );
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
        describedBy: listed.about.text && listed.about.by,
        description: listed.about.text,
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
