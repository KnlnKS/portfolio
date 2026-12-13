import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { BOARD_SLUG, matches, placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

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
  employment_type: maybe(Schema.String),
  locations: maybe(Schema.Array(Place)),
  published_on: maybe(Schema.String),
  shortcode: Schema.String,
  state: maybe(Schema.String),
  telecommuting: maybe(Schema.Boolean),
  title: Schema.String,
  url: Schema.String,
});

const Account = Schema.Struct({ jobs: Schema.Array(Job) });

interface Spot {
  readonly city?: string | undefined;
  readonly country?: string | undefined;
  readonly region?: string | undefined;
}

const placeOf = ({ city, country, region }: Spot) => {
  const name = placeName(city, region, country);
  return { address: name, name };
};

const placesOf = (job: typeof Job.Type) =>
  (job.locations?.length
    ? job.locations.filter(({ hidden }) => hidden !== true)
    : [{ city: job.city, country: job.country, region: job.state }]
  ).map(placeOf);

export const workable: AtsConnector = {
  ats: "workable",
  find: (html) =>
    [
      ...matches(
        html,
        new RegExp(
          String.raw`apply\.workable\.com/(?:api/v\d/(?:widget/)?accounts/)?(?!j/|api/)${BOARD_SLUG}`,
          "giu"
        )
      ),
      ...matches(
        html,
        new RegExp(String.raw`\b${BOARD_SLUG}\.workable\.com`, "giu")
      ),
      ...matches(html, /\bwhr_embed\(\s*(\d+)/gu),
    ].filter((board) => !NOT_ACCOUNTS.has(board)),
  leads: (html) =>
    Array.from(
      html.matchAll(/apply\.workable\.com\/j\/([\dA-F]+)\b/giu),
      ([, job]) => `https://apply.workable.com/j/${job}`
    ),
  postings: (board) =>
    fetchJson(
      `https://apply.workable.com/api/v1/widget/accounts/${board}?details=true`,
      Account
    ).pipe(
      Effect.map(({ jobs }) =>
        Object.values(Arr.groupBy(jobs, ({ shortcode }) => shortcode)).map(
          ([job, ...repeats]) => ({
            department: job.department ?? "",
            description: job.description ?? "",
            employment: job.employment_type ?? "",
            id: job.shortcode,
            locations: [job, ...repeats].flatMap(placesOf),
            pay: [],
            postedAt: job.published_on,
            title: job.title,
            url: job.url,
            workplace: job.telecommuting === true ? ("remote" as const) : null,
          })
        )
      )
    ),
};
