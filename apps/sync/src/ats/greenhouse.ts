import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { fetchJson, fetchJsonCached, fetchText, maybe } from "../http.ts";
import type { SourceError } from "../http.ts";
import { BOARD_SLUG, annual, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://boards-api.greenhouse.io/v1/boards";
const PAGE_WITHHELD = 403;

const isWithheld = ({ status }: SourceError) => status === PAGE_WITHHELD;
const HOSTED = String.raw`(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io`;

const Board = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      absolute_url: Schema.String,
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

const payOf = ({ pay_input_ranges }: Job) =>
  (pay_input_ranges ?? []).flatMap((range) =>
    Arr.fromNullishOr(
      annual(
        (range.min_cents ?? 0) / 100,
        (range.max_cents ?? 0) / 100,
        range.currency_type,
        range.title
      )
    )
  );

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
        `${HOSTED}/embed/job_(?:board|app)[^"'\\s<>]*?[?&]for=${BOARD_SLUG}`,
        "giu"
      )
    ),
    ...matches(
      html,
      new RegExp(
        `${HOSTED}/(?!embed\\b|v1\\b)${BOARD_SLUG}(?=[/?"'\\s<>#\\\\]|$)`,
        "giu"
      )
    ),
    ...matches(
      html,
      new RegExp(`boards-api\\.greenhouse\\.io/v1/boards/${BOARD_SLUG}`, "giu")
    ),
    ...matches(
      html,
      new RegExp(
        `greenhouse[_-]?board(?:[_-]?(?:token|id|name))?["']?\\s*[:=]\\s*["']${BOARD_SLUG}["']`,
        "giu"
      )
    ),
  ],
  leads: (html) =>
    Array.from(
      html.matchAll(/[?&]gh_jid=(\d+)/gu),
      ([, job]) => `https://boards.greenhouse.io/embed/job_app?token=${job}`
    ),
  vouching: (board) =>
    board.includes(".")
      ? Effect.succeed("")
      : Effect.all([
          fetchJson(`${API}/${board}/jobs?content=true`, Board),
          fetchText(
            `https://job-boards.greenhouse.io/embed/job_board?for=${board}`
          ).pipe(
            Effect.catchIf(isWithheld, () => Effect.succeed(""), Effect.fail)
          ),
        ]).pipe(
          Effect.map(([{ jobs }, page]) =>
            [
              page,
              ...jobs.flatMap((job) => [
                job.absolute_url,
                decodeHTML(job.content ?? ""),
              ]),
            ].join("\n")
          )
        ),
  postings: (board) =>
    fetchJsonCached(
      `${API}/${board}/jobs?content=true&pay_transparency=true`,
      Board
    ).pipe(
      Effect.map(({ jobs }) =>
        jobs.map((job) => ({
          department: job.departments?.[0]?.name ?? "",
          description: decodeHTML(job.content ?? ""),
          employment: "",
          id: String(job.id),
          locations: (job.location?.name ?? "")
            .split(/\s*[|•;]\s*/u)
            .map((place) => unaddressed(place)),
          pay: payOf(job),
          postedAt: job.first_published ?? job.updated_at,
          title: job.title,
          url: job.absolute_url,
          workplace: workplaceOf(job),
        }))
      )
    ),
};
