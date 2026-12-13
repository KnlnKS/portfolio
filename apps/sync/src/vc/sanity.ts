import type { CompanyStatus } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { statusOf } from "./connector.ts";
import type { PortfolioCompany } from "./connector.ts";

const Companies = Schema.Struct({
  result: Schema.Array(
    Schema.Struct({
      description: maybe(Schema.String),
      name: Schema.String,
      status: maybe(Schema.String),
      website: maybe(Schema.String),
    })
  ),
});

export const sanityCompanies = (
  project: string,
  query: string,
  status: (said?: string) => CompanyStatus | undefined = statusOf
) =>
  fetchJson(
    `https://${project}.apicdn.sanity.io/v2023-08-01/data/query/production?query=${encodeURIComponent(query)}`,
    Companies
  ).pipe(
    Effect.map(({ result }) =>
      result.map((company): PortfolioCompany => ({
        ...company,
        status: status(company.status),
      }))
    )
  );
