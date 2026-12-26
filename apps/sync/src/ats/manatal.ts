import { Effect, Schema } from "effect";

import { fetchJson, maybe, paged } from "../http.ts";
import { annual, datedOnceSeen, locatedAt, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const SITE = "https://www.careers-page.com";

const Jobs = Schema.Struct({
  count: Schema.Int,
  results: Schema.Array(
    Schema.Struct({
      city: maybe(Schema.String),
      country: maybe(Schema.String),
      currency_code: maybe(Schema.String),
      description: maybe(Schema.String),
      hash: Schema.String,
      is_salary_visible: maybe(Schema.Boolean),
      position_name: Schema.String,
      salary_max: maybe(Schema.FiniteFromString),
      salary_min: maybe(Schema.FiniteFromString),
      state: maybe(Schema.String),
    })
  ),
});

export const manatal: AtsConnector = {
  ats: "manatal",
  find: (html) =>
    matches(
      html,
      /(?<![\w.-])(?:www\.)?careers-page\.com\/(?!api\/|static\/|media\/)([a-z0-9][\w-]*)/giu
    ),
  postings: (board) =>
    paged(
      (page) =>
        fetchJson(`${SITE}/api/v1.0/c/${board}/jobs/?page=${page + 1}`, Jobs),
      ({ count, results }) => count / Math.max(results.length, 1)
    ).pipe(
      Effect.map((pages) =>
        pages
          .flatMap(({ results }) => results)
          .map((job) => ({
            department: "",
            description: job.description ?? "",
            id: job.hash,
            locations: [locatedAt(job.city, job.state, job.country)],
            pay: job.is_salary_visible
              ? annual(job.salary_min, job.salary_max, job.currency_code)
              : [],
            title: job.position_name,
            url: `${SITE}/${board}/job/${job.hash}`,
            workplace: null,
          }))
      ),
      Effect.flatMap((open) => datedOnceSeen({ ats: "manatal", board }, open))
    ),
};
