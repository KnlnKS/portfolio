import { Cache, Context, Effect, Layer, Schema } from "effect";
import type { HttpClient } from "effect/http";

import { capture, fetchJson, fetchPage, maybe } from "../http.ts";
import type { SourceError } from "../http.ts";
import type { ConsiderListing, PortfolioCompany } from "./connector.ts";

const COMPANIES_AT_MOST = 1000;
const HINTS = 5;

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
  const { cookie, html } = yield* fetchPage(`${origin}/jobs`);
  const token = yield* capture(origin, html, /"csrfToken":"([^"]+)"/u);
  return { cookie, token } satisfies Session;
});

const search = <A>(
  { board, origin }: Omit<ConsiderListing, "company">,
  session: Session,
  kind: "companies" | "jobs",
  schema: Schema.Codec<A, unknown>,
  { query, size }: { readonly query: object; readonly size: number }
) =>
  fetchJson(`${origin}/api-boards/search-${kind}`, schema, {
    body: { board: { id: board, isParent: true }, meta: { size }, query },
    headers: { cookie: session.cookie, "x-csrf-token": session.token },
  });

export class ConsiderSessions extends Context.Service<
  ConsiderSessions,
  Cache.Cache<string, Session, SourceError, HttpClient.HttpClient>
>()("sync/ConsiderSessions") {
  static readonly layer = Layer.effect(
    ConsiderSessions,
    Cache.make({
      capacity: 64,
      lookup: (origin: string) =>
        signIn(origin).pipe(
          Effect.tapError((refusal) =>
            Effect.logWarning(`${origin} gives no hints this run`, refusal)
          )
        ),
      requireServicesAt: "lookup",
    })
  );
}

export const considerHints = Effect.fn("considerHints")(function* hints(
  listings: readonly ConsiderListing[]
) {
  const sessions = yield* ConsiderSessions;
  const found = yield* Effect.forEach(
    listings,
    (listing) =>
      Cache.get(sessions, listing.origin).pipe(
        Effect.flatMap((session) =>
          search(listing, session, "jobs", Jobs, {
            query: { companies: [listing.company] },
            size: HINTS,
          })
        ),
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
    yield* signIn(origin),
    "companies",
    Companies,
    { query: { promoteFeatured: true }, size: COMPANIES_AT_MOST }
  );
  return companies
    .filter(
      ({ investorSlugs }) =>
        !investorSlugs?.some((slug) => excluding.includes(slug))
    )
    .map(({ description, domain, id, name }): PortfolioCompany => ({
      consider: { board, company: id, origin },
      description: description ?? undefined,
      name,
      website: domain ?? undefined,
    }));
});
