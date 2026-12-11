import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { annual, incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://jobs.dover.com/api/v1";

const CareersPage = Schema.Struct({ id: Schema.String });

const Groups = Schema.Array(
  Schema.Struct({
    id: maybe(Schema.String),
    jobs: Schema.Array(
      Schema.Struct({
        id: Schema.String,
        is_published: maybe(Schema.Boolean),
        is_sample: maybe(Schema.Boolean),
        title: Schema.String,
      })
    ),
    name: maybe(Schema.String),
  })
);

const Job = Schema.Struct({
  compensation: maybe(
    Schema.Struct({
      currency_code: maybe(Schema.String),
      employment_type: maybe(Schema.String),
      lower_bound: maybe(Schema.Number),
      open_to_sharing_comp: maybe(Schema.Boolean),
      salary_range_type: maybe(Schema.String),
      upper_bound: maybe(Schema.Number),
    })
  ),
  created: maybe(Schema.String),
  locations: maybe(Schema.Array(Schema.Struct({ name: maybe(Schema.String) }))),
  user_provided_description: maybe(Schema.String),
  workplace_type: maybe(Schema.String),
});

const listed = (board: string) =>
  fetchJson(`${API}/careers-page-slug/${board}`, CareersPage).pipe(
    Effect.flatMap(({ id }) =>
      fetchJson(`${API}/job-groups/${id}/job-groups`, Groups)
    ),
    Effect.map((groups) =>
      groups.flatMap((group) =>
        group.jobs
          .filter((job) => job.is_published !== false && job.is_sample !== true)
          .map((job) => ({
            ...job,
            department: group.id ? (group.name ?? "") : "",
          }))
      )
    )
  );

export const dover: AtsConnector = {
  ats: "dover",
  find: (html) =>
    matches(
      html,
      /(?:jobs\.dover\.com|app\.dover\.com\/(?:jobs|apply))\/([a-z0-9][\w-]*)/giu
    ),
  postings: incremental("dover", listed, (board, listing) =>
    fetchJson(`${API}/inbound/application-portal-job/${listing.id}`, Job).pipe(
      Effect.map((job) => {
        const pay = job.compensation;
        return {
          department: listing.department,
          description: job.user_provided_description ?? "",
          employment: pay?.employment_type ?? "",
          id: listing.id,
          locations: (job.locations ?? []).map(({ name }) =>
            unaddressed(name ?? "")
          ),
          pay: Arr.fromNullishOr(
            pay?.open_to_sharing_comp
              ? annual(
                  pay.lower_bound,
                  pay.upper_bound,
                  pay.currency_code,
                  pay.salary_range_type
                )
              : null
          ),
          postedAt: job.created,
          title: listing.title,
          url: `https://jobs.dover.com/${board}/${listing.id}`,
          workplace: classifyWorkplace(
            (job.workplace_type ?? "").replaceAll("_", " ")
          ),
        };
      })
    )
  ),
};
