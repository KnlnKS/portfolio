import type { Workplace } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { fetchJson, maybe, missing, paged } from "../http.ts";
import { BOARD_SLUG, incremental, linked, locatedAt } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const UNKNOWN_COMPANY = 422;
const API = "https://api.polymer.co/v1/hire/organizations";
const WORKPLACES: Readonly<Record<string, Workplace>> = {
  Hybrid: "hybrid",
  "No remote": "onsite",
  Remote: "remote",
};

const Listed = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Schema.String),
  id: Schema.Int,
  job_category_name: maybe(Schema.String),
  job_post_url: Schema.String,
  published_at: maybe(Schema.String),
  remoteness_pretty: maybe(Schema.String),
  state_region: maybe(Schema.String),
  title: Schema.String,
});

const Jobs = Schema.Struct({
  items: Schema.Array(Listed),
  meta: Schema.Struct({ total: Schema.Int }),
});

const Job = Schema.Struct({ description: maybe(Schema.String) });

export const polymer: AtsConnector = {
  ats: "polymer",
  find: linked(
    String.raw`jobs\.polymer\.co/${BOARD_SLUG}`,
    String.raw`api\.polymer\.co/v1/hire/organizations/${BOARD_SLUG}`
  ),
  postings: incremental(
    "polymer",
    (board) =>
      paged(
        (page) => fetchJson(`${API}/${board}/jobs?page=${page + 1}`, Jobs),
        ({ meta }) => meta.total
      ).pipe(
        Effect.catchIf(
          ({ status }) => status === UNKNOWN_COMPANY,
          ({ url }) => Effect.fail(missing(url, "No such company"))
        ),
        Effect.map((pages) =>
          pages.flatMap(({ items }) =>
            items.map((job) => ({ ...job, id: String(job.id) }))
          )
        )
      ),
    Effect.fnUntraced(function* detail(board, job) {
      const { description } = yield* fetchJson(
        `${API}/${board}/jobs/${job.id}`,
        Job
      );
      return {
        department: job.job_category_name ?? "",
        description: description ?? "",
        id: job.id,
        locations: [locatedAt(job.city, job.state_region, job.country)],
        pay: [],
        postedAt: job.published_at,
        title: job.title,
        url: job.job_post_url,
        workplace: WORKPLACES[job.remoteness_pretty ?? ""] ?? null,
      };
    })
  ),
};
