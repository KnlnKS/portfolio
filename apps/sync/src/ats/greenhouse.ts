import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { fetchJson, maybe } from "../http.ts";
import { annual, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://boards-api.greenhouse.io/v1/boards";
const HOSTED = String.raw`(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io`;
const SLUG = String.raw`([a-z0-9][\w.-]*)`;

const Board = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      absolute_url: Schema.String,
      company_name: maybe(Schema.String),
      content: maybe(Schema.String),
      departments: maybe(Schema.Array(Schema.Struct({ name: Schema.String }))),
      first_published: maybe(Schema.String),
      id: Schema.Number,
      location: maybe(Schema.Struct({ name: maybe(Schema.String) })),
      metadata: maybe(
        Schema.Array(
          Schema.Struct({ name: Schema.String, value: Schema.Unknown })
        )
      ),
      pay_input_ranges: maybe(
        Schema.Array(
          Schema.Struct({
            currency_type: maybe(Schema.String),
            max_cents: maybe(Schema.Number),
            min_cents: maybe(Schema.Number),
            title: maybe(Schema.String),
          })
        )
      ),
      title: Schema.String,
      updated_at: maybe(Schema.String),
    })
  ),
});

type Job = (typeof Board.Type)["jobs"][number];

const salaryOf = ({ pay_input_ranges }: Job) => {
  const range = pay_input_ranges?.[0];
  const max = (range?.max_cents ?? 0) / 100;
  // Ranges carry no interval; anything this small can only be an hourly rate.
  const hourly = /hour/iu.test(range?.title ?? "") || (max > 0 && max < 1000);
  return annual(
    (range?.min_cents ?? 0) / 100,
    max,
    range?.currency_type,
    hourly ? "hour" : "year"
  );
};

const workplaceOf = ({ metadata }: Job) => {
  const type = metadata?.find(({ name }) =>
    /location type|workplace/iu.test(name)
  );
  return typeof type?.value === "string" ? classifyWorkplace(type.value) : null;
};

export const greenhouse: AtsConnector = {
  ats: "greenhouse",
  find: (html) => [
    ...matches(
      html,
      new RegExp(
        `${HOSTED}/embed/job_(?:board|app)[^"'\\s<>]*?[?&]for=${SLUG}`,
        "giu"
      )
    ),
    ...matches(
      html,
      new RegExp(
        `${HOSTED}/(?!embed\\b|v1\\b)${SLUG}(?=[/?"'\\s<>#\\\\]|$)`,
        "giu"
      )
    ),
    ...matches(
      html,
      new RegExp(`boards-api\\.greenhouse\\.io/v1/boards/${SLUG}`, "giu")
    ),
  ],
  // Job links often point at a third-party careers host, so only the
  // board's company name says whose it is.
  owner: (board) =>
    fetchJson(`${API}/${board}/jobs`, Board).pipe(
      Effect.map(({ jobs: [job] }) =>
        job ? { name: job.company_name ?? "", website: undefined } : undefined
      )
    ),
  postings: (board) =>
    fetchJson(
      `${API}/${board}/jobs?content=true&pay_transparency=true`,
      Board
    ).pipe(
      Effect.map(({ jobs }) =>
        jobs.map((job) => ({
          department: job.departments?.[0]?.name ?? "",
          // The API serves the description HTML entity-escaped.
          description: decodeHTML(job.content ?? ""),
          employment: "",
          id: String(job.id),
          locations: (job.location?.name ?? "").split(/\s*[|•;]\s*/u),
          postedAt: job.first_published ?? job.updated_at ?? undefined,
          salary: salaryOf(job),
          title: job.title,
          url: job.absolute_url,
          workplace: workplaceOf(job),
        }))
      )
    ),
};
