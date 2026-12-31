import { epochDay } from "@portfolio/core/domain";
import { slugify } from "@portfolio/core/ids";
import { load } from "cheerio";
import { DateTime, Effect, Schema } from "effect";

import {
  BOARDS_AT_ONCE,
  COMPANIES_AT_ONCE,
  boardSearch,
  countByAts,
} from "./board.ts";
import {
  OWN_SITE,
  aboutOf,
  better,
  hasMovedTo,
  mergeCompanies,
  namedAsOnHomepage,
  statusCounts,
  withSlugs,
} from "./companies.ts";
import type { Company, Portfolio } from "./companies.ts";
import {
  broken,
  fetchPage,
  isRefusal,
  isUnreadable,
  sourceFailure,
} from "./http.ts";
import {
  Records,
  UNSEARCHED,
  addressed,
  aliasesIn,
  corrected,
  effective,
  isSearchable,
  notBackedByIn,
} from "./records.ts";
import type { CompanyRecord } from "./records.ts";
import { remembered } from "./store.ts";
import { domainOf } from "./url.ts";
import type { PortfolioCompany, VcConnector } from "./vc/connector.ts";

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

const Homepage = Schema.Struct({
  description: Schema.optional(Schema.String),
  landsOn: Schema.String,
  title: Schema.String,
});
type Homepage = typeof Homepage.Type;

const homepage = (domain: string) => {
  const url = `https://${domain}`;
  return fetchPage(url).pipe(
    Effect.timeoutOrElse({
      duration: "20 seconds",
      orElse: () => Effect.fail(broken(url, "The homepage took too long")),
    }),
    Effect.map(({ html, url: landed }): Homepage => {
      const $ = load(html);
      return {
        description:
          $('meta[name="description"]').attr("content") ||
          $('meta[property="og:description"]').attr("content") ||
          undefined,
        landsOn: domainOf(landed) ?? domain,
        title: [
          $('meta[property="og:site_name"]').attr("content"),
          $("title").first().text(),
        ]
          .filter(Boolean)
          .join(" | "),
      };
    }),
    Effect.catchIf(isRefusal, () => Effect.undefined)
  );
};

const asOnHomepage = (company: Company, page: Homepage | null | undefined) => {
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
};

const homepages = (domains: readonly string[]) =>
  remembered("homepages", domains, Homepage, homepage, COMPANIES_AT_ONCE);

const asOnHomepages = Effect.fn("asOnHomepages")(function* asOnHomepages(
  portfolios: readonly Portfolio[],
  known: ReadonlyMap<string, CompanyRecord>
) {
  const aliases = aliasesIn(known);
  const notBackedBy = notBackedByIn(known);
  const listed = mergeCompanies(portfolios, aliases, notBackedBy);
  const pages = yield* homepages(
    listed.flatMap(({ domain }) => (known.has(domain) ? [] : [domain]))
  );
  const moves = new Map(
    listed.flatMap((company): [string, string][] => {
      const landsOn = pages.get(company.domain)?.landsOn;
      return landsOn &&
        !known.get(company.domain)?.override &&
        hasMovedTo(company, landsOn)
        ? [[company.domain, landsOn]]
        : [];
    })
  );
  const pageAt = new Map(
    [...pages].map(([domain, page]) => [moves.get(domain) ?? domain, page])
  );
  return {
    companies: mergeCompanies(
      portfolios,
      new Map([...moves, ...aliases]),
      notBackedBy
    ).map((company) => asOnHomepage(company, pageAt.get(company.domain))),
    movedFrom: new Map([...moves].map(([from, to]) => [to, from])),
  };
});

const portfolioOf = Effect.fn("portfolioOf")(function* portfolioOf(
  { investor, portfolio }: VcConnector,
  known: ReadonlyMap<string, CompanyRecord>
) {
  const { changed, companies } = yield* portfolio.pipe(
    Effect.map((listed) => ({ changed: false, companies: listed })),
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning(
          `${investor.name} failed, keeping the companies recorded for it`,
          error
        ),
        {
          changed: isUnreadable(error),
          companies: recordedFor(investor.slug, known),
        }
      )
    )
  );
  yield* Effect.logInfo(
    `${investor.name}: ${companies.length} companies`,
    statusCounts(companies)
  );
  return { changed, companies, investor };
});

const failIfChanged = (firms: readonly string[]) =>
  firms.length === 0
    ? Effect.void
    : Effect.die(
        `The pages of ${firms.join(", ")} no longer read as their connectors expect. Every record is written, but these firms' new companies and exits are missed until they are read again. Fix: match each firm's connector in apps/sync/src/vc to its pages.`
      );

export const discover = Effect.fn("discover")(function* discover(
  investors: readonly VcConnector[]
) {
  const records = yield* Records;
  const today = epochDay(DateTime.toEpochMillis(yield* DateTime.now));
  const known = yield* records.read;
  const boards = yield* boardSearch(today);
  const systems = Map.groupBy(known, ([, { board }]) => board?.ats);
  for (const [system, companies] of systems) {
    yield* Effect.forEach(
      companies,
      ([domain, record]) => {
        const { name, status } = corrected(record, record.override);
        const company = { domain, name, names: [name], status };
        return isSearchable(company, record.override)
          ? boards.prepare(company, record)
          : Effect.void;
      },
      { concurrency: system ? BOARDS_AT_ONCE : 64, discard: true }
    ).pipe(Effect.forkChild);
  }
  const [portfolios] = yield* Effect.all(
    [
      Effect.forEach(investors, (connector) => portfolioOf(connector, known), {
        concurrency: "unbounded",
      }),
      homepages([...known.keys()]),
    ],
    { concurrency: "unbounded" }
  );
  const { companies, movedFrom } = yield* asOnHomepages(portfolios, known);
  yield* Effect.logInfo(`${companies.length} companies to look over`);
  const recordedAt = (domain: string) =>
    known.has(domain) ? domain : (movedFrom.get(domain) ?? domain);
  const held = new Map(
    addressed(known).map(({ domain, slug }) => [domain, slug])
  );
  const atAddresses = withSlugs(
    companies.map((company) => ({
      ...company,
      slug: held.get(recordedAt(company.domain)) ?? null,
    })),
    held.values()
  );

  let done = 0;
  const unanswered: string[] = [];
  const found = yield* Effect.forEach(
    atAddresses,
    Effect.fnUntraced(function* record(listed) {
      const previous = known.get(recordedAt(listed.domain));
      const override = previous?.override;
      const status = listed.status ?? previous?.status ?? null;
      const company = corrected({ ...listed, status }, override);
      const finding = isSearchable(company, override)
        ? yield* boards.find(company, previous ?? UNSEARCHED).pipe(
            Effect.catch((error) => {
              unanswered.push(
                `${URL.parse(error.url)?.host ?? error.url} ${sourceFailure(error)}`
              );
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
        slug: listed.slug === slugify(listed.name) ? null : listed.slug,
        status,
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

  if (unanswered.length > 0) {
    yield* Effect.logWarning(
      `${unanswered.length} companies got no answer about their board; looking again next run`,
      Object.fromEntries(
        Array.from(
          Map.groupBy(unanswered, (reason) => reason),
          ([reason, failures]) => [reason, failures.length]
        )
      )
    );
  }
  const unlabelled = found
    .map(effective)
    .filter(({ board, status }) => board !== null && status === null)
    .map(({ name }) => name);
  if (unlabelled.length > 0) {
    yield* Effect.logWarning(
      `No investor gives a status for these companies, so the site leaves out the jobs on their boards: ${unlabelled.join(", ")}. Fix: record a fallback for each in companies/.`
    );
  }
  yield* Effect.logInfo(
    `${found.length} companies recorded, ${unlisted.length} no longer listed`,
    countByAts(found.map(({ board }) => board))
  );
  yield* failIfChanged(
    portfolios
      .filter(({ changed }) => changed)
      .map(({ investor }) => investor.name)
  );
});
