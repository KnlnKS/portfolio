import { classifyWorkplace } from "@portfolio/core/workplace";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, fetchPage, fetchText, maybe } from "../http.ts";
import {
  BOARD_SLUG,
  hiringAt,
  incremental,
  linked,
  locatedAt,
  subdomain,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { statedPay } from "./stated-pay.ts";

const NOT_ACCOUNTS = new Set(["apply", "www", "jobs", "resources"]);

const Place = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Schema.String),
  hidden: maybe(Schema.Boolean),
  region: maybe(Schema.String),
});

const Job = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Schema.String),
  department: maybe(Schema.String),
  description: maybe(Schema.String),
  locations: maybe(Schema.Array(Place)),
  published_on: maybe(Schema.String),
  shortcode: Schema.String,
  state: maybe(Schema.String),
  title: Schema.String,
  url: Schema.String,
});

const Account = Schema.Struct({ jobs: Schema.Array(Job) });

const placesOf = (job: typeof Job.Type) =>
  Arr.match(job.locations?.filter(({ hidden }) => hidden !== true) ?? [], {
    onEmpty: () => [
      { city: job.city, country: job.country, region: job.state },
    ],
    onNonEmpty: (shown) => shown,
  }).map(({ city, country, region }) => locatedAt(city, region, country));

const accountsIn = linked(
  String.raw`apply\.workable\.com/(?:api/v\d/(?:widget/)?accounts/)?(?!j/|api/)${BOARD_SLUG}`,
  String.raw`${subdomain(BOARD_SLUG)}\.workable\.com`,
  String.raw`\bwhr_embed\(\s*(\d+)`
);

const NUMBERED = /^\d+$/u;
const WORKPLACE = /^\*\*Workplace:\*\* (.+)$/mu;
const SALARY = /^\*\*Salary:\*\* (.+)$/mu;

const slugOf = (board: string, jobs: readonly (typeof Job.Type)[]) => {
  const [job] = jobs;
  return job && NUMBERED.test(board)
    ? Effect.map(fetchPage(job.url), ({ url }) => accountsIn(url)[0] ?? board)
    : Effect.succeed(board);
};

const account = (board: string) =>
  `https://apply.workable.com/api/v1/widget/accounts/${board}`;

export const workable: AtsConnector = {
  ats: "workable",
  find: (html) => accountsIn(html).filter((board) => !NOT_ACCOUNTS.has(board)),
  leads: (html) =>
    Array.from(
      html.matchAll(/apply\.workable\.com\/j\/([\dA-F]+)\b/giu),
      ([, job]) => `https://apply.workable.com/j/${job}`
    ),
  hiring: (board) => hiringAt(account(board)),
  postings: incremental(
    "workable",
    Effect.fnUntraced(function* list(board: string) {
      const { jobs } = yield* fetchJson(
        `${account(board)}?details=true`,
        Account
      );
      const slug = yield* slugOf(board, jobs);
      return Object.values(Arr.groupBy(jobs, ({ shortcode }) => shortcode)).map(
        ([job, ...repeats]) => ({
          department: job.department ?? "",
          description: job.description ?? "",
          id: job.shortcode,
          locations: [job, ...repeats].flatMap(placesOf),
          page: `https://apply.workable.com/${slug}/jobs/view/${job.shortcode}.md`,
          postedAt: job.published_on,
          title: job.title,
          url: job.url,
        })
      );
    }),
    (_board, { page, ...posting }) =>
      Effect.map(fetchText(page), (text) => ({
        ...posting,
        pay: statedPay(SALARY.exec(text)?.[1] ?? ""),
        workplace: classifyWorkplace(WORKPLACE.exec(text)?.[1] ?? ""),
      }))
  ),
};
