import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { hasOpening } from "../openings.ts";
import { incremental, linked, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { annual } from "./stated-pay.ts";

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

const listed = Effect.fnUntraced(function* listed(board: string) {
  const { id, slug } = yield* fetchJson(
    IS_CAREERS_PAGE_ID.test(board)
      ? `${API}/careers-page/${board}`
      : `${API}/careers-page-slug/${board}`,
    CareersPage
  );
  const groups = yield* fetchJson(`${API}/job-groups/${id}/job-groups`, Groups);
  return groups.flatMap((group) =>
    group.jobs
      .filter((job) => job.is_published !== false && job.is_sample !== true)
      .map((job) => ({
        ...job,
        department: group.id ? (group.name ?? "") : "",
        page: slug ?? board,
      }))
  );
});

export const dover: AtsConnector = {
  ats: "dover",
  find: linked(
    String.raw`(?:jobs\.dover\.com|app\.dover\.com/(?:jobs|apply))/(?![\w-]+/careers/)([a-z0-9][\w-]*)`,
    String.raw`dover\.com/[\w-]+/careers/(${CAREERS_PAGE_ID})`
  ),
  hiring: (board) => Effect.map(listed(board), hasOpening),
  postings: incremental("dover", listed, (_board, listing) =>
    fetchJson(`${API}/inbound/application-portal-job/${listing.id}`, Job).pipe(
      Effect.map((job) => {
        const pay = job.compensation;
        return {
          department: listing.department,
          description: job.user_provided_description ?? "",
          id: listing.id,
          locations: (job.locations ?? []).map(({ name }) =>
            unaddressed(name ?? "")
          ),
          pay: pay?.open_to_sharing_comp
            ? annual(
                pay.lower_bound,
                pay.upper_bound,
                pay.currency_code,
                pay.salary_range_type
              )
            : [],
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
