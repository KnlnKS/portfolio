import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import {
  capture,
  fetchJsonCached,
  fetchText,
  maybe,
  parseJson,
} from "../http.ts";
import { annual, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Components = Schema.Array(
  Schema.Struct({
    compensationType: maybe(Schema.String),
    currencyCode: maybe(Schema.String),
    interval: maybe(Schema.String),
    maxValue: maybe(Schema.Number),
    minValue: maybe(Schema.Number),
  })
);

const Spot = Schema.Struct({
  address: Schema.NullOr(
    Schema.Struct({
      postalAddress: Schema.Struct({
        addressCountry: maybe(Schema.String),
        addressLocality: maybe(Schema.String),
        addressRegion: maybe(Schema.String),
      }),
    })
  ),
  location: maybe(Schema.String),
});

const Board = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      ...Spot.fields,
      compensation: maybe(
        Schema.Struct({
          compensationTiers: Schema.Array(
            Schema.Struct({ components: maybe(Components) })
          ),
          summaryComponents: maybe(Components),
        })
      ),
      department: maybe(Schema.String),
      descriptionHtml: maybe(Schema.String),
      employmentType: maybe(Schema.String),
      id: Schema.String,
      isListed: maybe(Schema.Boolean),
      isRemote: maybe(Schema.Boolean),
      jobUrl: Schema.String,
      publishedAt: maybe(Schema.String),
      secondaryLocations: maybe(Schema.Array(Spot)),
      team: maybe(Schema.String),
      title: Schema.String,
      workplaceType: maybe(Schema.String),
    })
  ),
});

const Organization = Schema.Struct({
  organization: Schema.Struct({ publicWebsite: maybe(Schema.String) }),
});
const ORGANIZATION =
  /("organization":\{"organizationId":.*?"publicWebsite":(?:null|"[^"]*"))/u;

type Job = (typeof Board.Type)["jobs"][number];

const payOf = ({ compensation }: Job) =>
  [
    compensation?.summaryComponents,
    ...(compensation?.compensationTiers ?? []).map(
      ({ components }) => components
    ),
  ].flatMap((components) => {
    const salary = components?.find(
      ({ compensationType }) => compensationType === "Salary"
    );
    return Arr.fromNullishOr(
      annual(
        salary?.minValue,
        salary?.maxValue,
        salary?.currencyCode,
        salary?.interval
      )
    );
  });

const locationOf = ({ address, location }: typeof Spot.Type) => {
  const postal = address?.postalAddress;
  return {
    address: Arr.dedupe(
      [
        postal?.addressLocality,
        postal?.addressRegion,
        postal?.addressCountry,
      ].flatMap((part) => part ?? [])
    ).join(", "),
    name: location ?? "",
  };
};

const workplaceOf = ({ isRemote, workplaceType }: Job) =>
  classifyWorkplace(workplaceType ?? "") ?? (isRemote ? "remote" : null);

export const ashby: AtsConnector = {
  ats: "ashby",
  find: (html) =>
    matches(
      html,
      /(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/(?!api\/)((?:[\w.-]|%20)+)/giu
    ),
  vouching: (board) => {
    const url = `https://jobs.ashbyhq.com/${board}`;
    return fetchText(url).pipe(
      Effect.flatMap((html) => capture(url, html, ORGANIZATION)),
      Effect.flatMap((found) => parseJson(url, Organization)(`{${found}}}`)),
      Effect.map(({ organization }) => organization.publicWebsite ?? "")
    );
  },
  postings: (board) =>
    fetchJsonCached(
      `https://api.ashbyhq.com/posting-api/job-board/${board}?includeCompensation=true`,
      Board
    ).pipe(
      Effect.map(({ jobs }) =>
        jobs
          .filter((job) => job.isListed !== false)
          .map((job) => ({
            department: job.department ?? job.team ?? "",
            description: job.descriptionHtml ?? "",
            employment: job.employmentType ?? "",
            id: job.id,
            locations: [job, ...(job.secondaryLocations ?? [])].map(locationOf),
            pay: payOf(job),
            postedAt: job.publishedAt,
            title: job.title,
            url: job.jobUrl,
            workplace: workplaceOf(job),
          }))
      )
    ),
};
