import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { annual, incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://jobs.dover.com/api/v1";

const CAREERS_PAGE_ID = String.raw`[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}`;
const IS_CAREERS_PAGE_ID = new RegExp(`^${CAREERS_PAGE_ID}$`, "u");

const CareersPage = Schema.Struct({
  id: Schema.String,
  slug: maybe(Schema.String),
});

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

const careersPage = (board: string) =>
  fetchJson(
    IS_CAREERS_PAGE_ID.test(board)
      ? `${API}/careers-page/${board}`
      : `${API}/careers-page-slug/${board}`,
    CareersPage
  );

const listed = (board: string) =>
  careersPage(board).pipe(
    Effect.flatMap(({ id, slug }) =>
      fetchJson(`${API}/job-groups/${id}/job-groups`, Groups).pipe(
        Effect.map((groups) => ({ groups, page: slug ?? board }))
      )
    ),
    Effect.map(({ groups, page }) =>
      groups.flatMap((group) =>
        group.jobs
          .filter((job) => job.is_published !== false && job.is_sample !== true)
          .map((job) => ({
            ...job,
            department: group.id ? (group.name ?? "") : "",
            page,
          }))
      )
    )
  );

export const dover: AtsConnector = {
  ats: "dover",
  find: (html) => [
    ...matches(
      html,
      /(?:jobs\.dover\.com|app\.dover\.com\/(?:jobs|apply))\/(?![\w-]+\/careers\/)([a-z0-9][\w-]*)/giu
    ),
    ...matches(
      html,
      new RegExp(
        String.raw`dover\.com/[\w-]+/careers/(${CAREERS_PAGE_ID})`,
        "giu"
      )
    ),
  ],
  postings: incremental("dover", listed, (_board, listing) =>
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
          url: `https://jobs.dover.com/${listing.page}/${listing.id}`,
          workplace: classifyWorkplace(
            (job.workplace_type ?? "").replaceAll("_", " ")
          ),
        };
      })
    )
  ),
};
