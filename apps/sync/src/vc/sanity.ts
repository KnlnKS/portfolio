import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { statusOf } from "./connector.ts";
import type { PortfolioCompany } from "./connector.ts";

export const sanity = <A>(
  project: string,
  query: string,
  schema: Schema.Codec<A, unknown>
) =>
  fetchJson(
    `https://${project}.apicdn.sanity.io/v2023-08-01/data/query/production?query=${encodeURIComponent(query)}`,
    Schema.Struct({ result: schema })
  ).pipe(Effect.map(({ result }) => result));

const Companies = Schema.Array(
  Schema.Struct({
    description: maybe(Schema.String),
    name: Schema.String,
    status: maybe(Schema.String),
    website: maybe(Schema.String),
  })
);

export const sanityCompanies = (project: string, query: string) =>
  sanity(project, query, Companies).pipe(
    Effect.map((companies) =>
      companies.map(({ status, ...company }): PortfolioCompany => ({
        ...company,
        status: statusOf(status),
      }))
    )
  );
