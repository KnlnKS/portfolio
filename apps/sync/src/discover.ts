import { epochDay } from "@portfolio/core/domain";
import { load } from "cheerio";
import { DateTime, Effect, Schema } from "effect";

import { COMPANIES_AT_ONCE, countByAts, findBoard } from "./board.ts";
import {
  OWN_SITE,
  aboutOf,
  better,
  isNamedVariously,
  mergeCompanies,
  namedAsOnHomepage,
  statusCounts,
} from "./companies.ts";
import type { Company } from "./companies.ts";
import { broken, fetchText } from "./http.ts";
import {
  Records,
  UNSEARCHED,
  aliasesIn,
  corrected,
  isSearchable,
} from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { remembered } from "./store.ts";
import { fits } from "./vc/connector.ts";
import type { PortfolioCompany, VcConnector } from "./vc/connector.ts";
import { investors } from "./vc/registry.ts";

const PROGRESS_EVERY = 500;
const SITE_RANK = aboutOf("", OWN_SITE).rank;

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

const Homepage = Schema.Struct({
  description: Schema.optional(Schema.String),
  title: Schema.String,
});

const homepage = (domain: string) => {
  const url = `https://${domain}`;
  return fetchText(url).pipe(
    Effect.timeoutOrElse({
      duration: "20 seconds",
      orElse: () => Effect.fail(broken(url, "The homepage took too long")),
    }),
    Effect.map((html) => {
      const $ = load(html);
      return {
        description:
          $('meta[name="description"]').attr("content") ||
          $('meta[property="og:description"]').attr("content") ||
          undefined,
        title: [
          $('meta[property="og:site_name"]').attr("content"),
          $("title").first().text(),
        ]
          .filter(Boolean)
          .join(" | "),
      };
    })
  );
};

const wantsOwnWords = ({ about }: Company) =>
  !fits(about.text) || about.rank > SITE_RANK;

const asOnHomepages = Effect.fn("asOnHomepages")(function* asOnHomepages(
  companies: readonly Company[]
) {
  const read = yield* remembered(
    "homepages",
    companies
      .filter((company) => wantsOwnWords(company) || isNamedVariously(company))
      .map(({ domain }) => domain),
    Homepage,
    homepage,
    COMPANIES_AT_ONCE
  );
  return companies.map((company): Company => {
    const page = read.get(company.domain);
    if (!page) {
      return company;
    }
    const named = namedAsOnHomepage(company, page.title);
    return page.description
      ? {
          ...named,
          about: better(
            company.about,
            aboutOf(company.domain, OWN_SITE, page.description)
          ),
        }
      : named;
  });
});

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
  const companies = yield* asOnHomepages(
    mergeCompanies(portfolios, aliasesIn(known))
  );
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
