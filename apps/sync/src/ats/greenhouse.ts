import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import { fetchJson, fetchJsonCached, fetchText, maybe } from "../http.ts";
import type { SourceError } from "../http.ts";
import { BOARD_SLUG, hiringAt, linked, unaddressed } from "./connector.ts";
import type { AtsConnector, Pay } from "./connector.ts";
import { annual, earningsLabel } from "./stated-pay.ts";
import { stripeListings } from "./stripe.ts";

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
      internal_job_id: maybe(Schema.Int),
      location: maybe(Schema.Struct({ name: maybe(Schema.String) })),
      metadata: maybe(
        Schema.Array(
          Schema.Struct({ name: Schema.String, value: Schema.Unknown })
        )
      ),
      offices: maybe(
        Schema.Array(Schema.Struct({ name: maybe(Schema.String) }))
      ),
      pay_input_ranges: maybe(
        Schema.Array(
          Schema.Struct({
            blurb: maybe(Schema.String),
            currency_type: maybe(Schema.String),
            max_cents: maybe(Schema.Number),
            min_cents: maybe(Schema.Number),
            title: maybe(Schema.String),
          })
        )
      ),
      title: Schema.String,
    })
  ),
});

type Job = (typeof Board.Type)["jobs"][number];

const SENT_WHOLE = new Set(["HUF", "JPY"]);

const CONDITIONAL =
  /\bnon-commissionable roles or on[- ]target earnings for commissionable roles\b/iu;

const payOf = ({ departments, pay_input_ranges }: Job) => {
  const ranges = pay_input_ranges ?? [];
  const conditional = ranges.some(({ blurb }) => CONDITIONAL.test(blurb ?? ""));
  return ranges.flatMap((range) => {
    const note =
      /\bfor sales roles\b/iu.test(range.blurb ?? "") &&
      !departments?.some(({ name }) => /\bsales$/iu.test(name))
        ? undefined
        : range.blurb;
    const unit = SENT_WHOLE.has(range.currency_type ?? "") ? 1 : 100;
    const label = range.title ?? "";
    return annual(
      (range.min_cents ?? 0) / unit,
      (range.max_cents ?? 0) / unit,
      range.currency_type,
      label
    ).map((pay): Pay =>
      pay.kind === "yearly" && conditional
        ? { ...pay, kind: "baseOrTarget", label }
        : { ...pay, label: earningsLabel(label, note) }
    );
  });
};

const NAMES_ONLY_A_WORKPLACE =
  /^(?:hybrid|distributed|in[- ]office|on[- ]?site)$/iu;

const ENUMERATED =
  /^(?:\p{Lu}[\p{Ll}]+(?: \p{Lu}\p{Ll}+)*, ){2,}(?:or|and) \p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)*$/u;

const locationsOf = ({ location, offices }: Job) => {
  const locationName = location?.name ?? "";
  const named = ENUMERATED.test(locationName)
    ? locationName.split(/, (?:(?:or|and) )?/u)
    : locationName.split(/\s*[|•;]\s*/u);
  const placed = named.every((part) => NAMES_ONLY_A_WORKPLACE.test(part))
    ? [...named, ...(offices ?? []).map(({ name }) => name ?? "")]
    : named;
  return placed.map((place) => unaddressed(place));
};

const NAMES_A_WORKPLACE =
  /^(?:\d-)?(?:fully )?(?:remote|hybrid|on[- ]?site|in[- ]office)(?: ?[,(].*)?$/iu;

const workplaceOf = ({ metadata }: Job) =>
  classifyWorkplace(
    (metadata ?? [])
      .flatMap(({ value }) => value)
      .filter(
        (value) => typeof value === "string" && NAMES_A_WORKPLACE.test(value)
      )
      .join(" ")
  );

export const greenhouse: AtsConnector = {
  ats: "greenhouse",
  datesJobs: true,
  find: linked(
    `${HOSTED}/embed/job_(?:board|app)[^"'\\s<>]*?[?&]for=${BOARD_SLUG}`,
    `${HOSTED}/(?!embed\\b|v1\\b)${BOARD_SLUG}(?=[/?"'\\s<>#\\\\]|$)`,
    `boards-api\\.greenhouse\\.io/v1/boards/${BOARD_SLUG}`,
    `greenhouse[_-]?board(?:[_-]?(?:token|id|name))?["']?\\s*[:=]\\s*["']${BOARD_SLUG}["']`
  ),
  leads: (html) =>
    Array.from(
      html.matchAll(/[?&]gh_jid=(\d+)/gu),
      ([, job]) => `https://boards.greenhouse.io/embed/job_app?token=${job}`
    ),
  hiring: (board) => hiringAt(`${API}/${board}/jobs`),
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
          id: String(job.id),
          locations: locationsOf(job),
          pay: payOf(job),
          postedAt: job.first_published,
          requisition: job.internal_job_id?.toString(),
          title: job.title,
          url: job.absolute_url,
          workplace: workplaceOf(job),
        }))
      ),
      Effect.flatMap((posts) =>
        board === "stripe" ? stripeListings(posts) : Effect.succeed(posts)
      )
    ),
};
