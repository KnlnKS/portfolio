import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import type { PortfolioCompany } from "./connector.ts";

// Fixed by the server, whatever `hitsPerPage` says.
const PAGE = 12;

const Results = Schema.Struct({
  results: Schema.Struct({
    companies: Schema.Array(
      Schema.Struct({
        description: maybe(Schema.String),
        domain: maybe(Schema.String),
        name: Schema.String,
      })
    ),
    count: Schema.Number,
  }),
});

/** Every company on a Getro-hosted job board. */
export const getro = (collection: number) =>
  paged(
    (page) =>
      fetchJson(
        `https://api.getro.com/api/v2/collections/${collection}/search/companies`,
        Results,
        { body: { filters: { page }, hitsPerPage: PAGE, page, query: "" } }
      ),
    (first) => Math.ceil(first.results.count / PAGE)
  ).pipe(
    Effect.map((pages) =>
      pages.flatMap(({ results }) =>
        results.companies.map(
          ({ description, domain, name }): PortfolioCompany => ({
            description: description ?? undefined,
            name,
            website: domain ?? undefined,
          })
        )
      )
    )
  );
