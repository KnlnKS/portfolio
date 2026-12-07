import { Effect, Schema } from "effect";

import { capture, fetchJson, fetchPage, maybe } from "../http.ts";
import type { PortfolioCompany } from "./connector.ts";

const SIZE = 1000;
const HINTS = 5;

const Companies = Schema.Struct({
  companies: Schema.Array(
    Schema.Struct({
      description: maybe(Schema.String),
      domain: maybe(Schema.String),
      investorSlugs: maybe(Schema.Array(Schema.String)),
      name: Schema.String,
    })
  ),
});

const Jobs = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      applyUrl: maybe(Schema.String),
      companyDomain: maybe(Schema.String),
    })
  ),
  meta: Schema.Struct({ sequence: maybe(Schema.String) }),
});

export const consider = Effect.fn("consider")(function* consider(
  origin: string,
  board: string,
  excluding: readonly string[] = []
) {
  const { cookie, html } = yield* fetchPage(`${origin}/jobs`);
  const token = yield* capture(origin, html, /"csrfToken":"([^"]+)"/u);
  const search = <A>(
    kind: "companies" | "jobs",
    schema: Schema.Codec<A, unknown>,
    sequence?: string
  ) =>
    fetchJson(`${origin}/api-boards/search-${kind}`, schema, {
      body: {
        board: { id: board, isParent: true },
        meta: { sequence, size: SIZE },
        query: { promoteFeatured: true },
      },
      headers: { cookie, "x-csrf-token": token },
    });

  const hints = new Map<string, string[]>();
  let sequence: string | undefined;
  do {
    const { jobs, meta } = yield* search("jobs", Jobs, sequence);
    for (const { applyUrl, companyDomain } of jobs) {
      const urls = hints.get(companyDomain ?? "") ?? [];
      if (applyUrl && companyDomain && urls.length < HINTS) {
        hints.set(companyDomain, [...urls, applyUrl]);
      }
    }
    sequence = jobs.length < SIZE ? undefined : (meta.sequence ?? undefined);
  } while (sequence !== undefined);

  const { companies } = yield* search("companies", Companies);
  return companies
    .filter(
      ({ investorSlugs }) =>
        !investorSlugs?.some((slug) => excluding.includes(slug))
    )
    .map(({ description, domain, name }): PortfolioCompany => ({
      description: description ?? undefined,
      hints: hints.get(domain ?? ""),
      name,
      website: domain ?? undefined,
    }));
});
