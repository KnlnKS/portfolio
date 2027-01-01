import { Cache, Context, Effect, Layer, Schema, Semaphore } from "effect";
import type { HttpClient } from "effect/http";

import {
  SentAgainAfter,
  capture,
  fetchJson,
  fetchPage,
  maybe,
} from "../http.ts";
import type { SourceError } from "../http.ts";
import { HINTS } from "./connector.ts";
import type { ConsiderListing, PortfolioCompany } from "./connector.ts";

const COMPANIES_AT_MOST = 1000;

const Companies = Schema.Struct({
  companies: Schema.Array(
    Schema.Struct({
      description: maybe(Schema.String),
      domain: maybe(Schema.String),
      id: Schema.String,
      investorSlugs: maybe(Schema.Array(Schema.String)),
      name: Schema.String,
    })
  ),
});

const Jobs = Schema.Struct({
  jobs: Schema.Array(Schema.Struct({ applyUrl: maybe(Schema.String) })),
});

interface Session {
  readonly cookie: string;
  readonly token: string;
}

const signIn = Effect.fn("consider.signIn")(function* signIn(origin: string) {
  const { cookie, html } = yield* fetchPage(`${origin}/companies`);
  const token = yield* capture(origin, html, /"csrfToken":"([^"]+)"/u);
  return { cookie, token } satisfies Session;
});

export class ConsiderBoards extends Context.Service<
  ConsiderBoards,
  {
    readonly sessions: Cache.Cache<
      string,
      Session,
      SourceError,
      HttpClient.HttpClient
    >;
    readonly turns: Semaphore.Semaphore;
  }
>()("sync/ConsiderBoards") {
  static readonly layer = Layer.effect(
    ConsiderBoards,
    Effect.gen(function* shared() {
      const turns = yield* Semaphore.make(8);
      const sessions = yield* Cache.make({
        capacity: 64,
        lookup: (origin: string) =>
          signIn(origin).pipe(
            turns.withPermits(1),
            Effect.tapError((refusal) =>
              Effect.logWarning(`${origin} gives no hints this run`, refusal)
            )
          ),
        requireServicesAt: "lookup",
      });
      return { sessions, turns };
    })
  );
}

const search = Effect.fn("consider.search")(function* search<A>(
  { board, origin }: Omit<ConsiderListing, "company">,
  kind: "companies" | "jobs",
  schema: Schema.Codec<A, unknown>,
  { query, size }: { readonly query: object; readonly size: number }
) {
  const { sessions, turns } = yield* ConsiderBoards;
  const session = yield* Cache.get(sessions, origin);
  return yield* turns.withPermits(1)(
    fetchJson(`${origin}/api-boards/search-${kind}`, schema, {
      body: { board: { id: board, isParent: true }, meta: { size }, query },
      headers: { cookie: session.cookie, "x-csrf-token": session.token },
    })
  );
});

export const considerJobs = <A>(
  listing: ConsiderListing,
  schema: Schema.Codec<A, unknown>,
  size: number
) =>
  search(listing, "jobs", schema, {
    query: { companies: [listing.company] },
    size,
  });

export const considerHints = Effect.fn("considerHints")(function* hints(
  listings: readonly ConsiderListing[]
) {
  const found = yield* Effect.forEach(
    listings,
    (listing) =>
      considerJobs(listing, Jobs, HINTS).pipe(
        Effect.map(({ jobs }) =>
          jobs.flatMap(({ applyUrl }) => applyUrl ?? [])
        ),
        Effect.orElseSucceed((): string[] => [])
      ),
    { concurrency: "unbounded" }
  );
  return found.flat();
});

export const consider = Effect.fn("consider")(function* consider(
  origin: string,
  board: string,
  excluding: readonly string[] = []
) {
  const { companies } = yield* search(
    { board, origin },
    "companies",
    Companies,
    {
      query: { promoteFeatured: true },
      size: COMPANIES_AT_MOST,
    }
  ).pipe(Effect.provideService(SentAgainAfter, "5 seconds"));
  return companies
    .filter(
      ({ investorSlugs }) =>
        !investorSlugs?.some((slug) => excluding.includes(slug))
    )
    .map(({ description, domain, id, name }): PortfolioCompany => ({
      consider: { board, company: id, origin },
      copy: "consider",
      description,
      name,
      website: domain,
    }));
});
