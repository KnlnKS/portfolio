import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { annual, matches, maybe } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Board = Schema.Struct({
  jobs: Schema.Array(
    Schema.Struct({
      compensation: maybe(
        Schema.Struct({
          summaryComponents: maybe(
            Schema.Array(
              Schema.Struct({
                compensationType: maybe(Schema.String),
                currencyCode: maybe(Schema.String),
                interval: maybe(Schema.String),
                maxValue: maybe(Schema.Number),
                minValue: maybe(Schema.Number),
              })
            )
          ),
        })
      ),
      department: maybe(Schema.String),
      descriptionHtml: maybe(Schema.String),
      employmentType: maybe(Schema.String),
      id: Schema.String,
      isListed: maybe(Schema.Boolean),
      isRemote: maybe(Schema.Boolean),
      jobUrl: Schema.String,
      location: maybe(Schema.String),
      publishedAt: maybe(Schema.String),
      secondaryLocations: maybe(
        Schema.Array(Schema.Struct({ location: maybe(Schema.String) }))
      ),
      team: maybe(Schema.String),
      title: Schema.String,
      workplaceType: maybe(Schema.String),
    })
  ),
});

const Organization = Schema.Struct({
  data: Schema.Struct({
    organization: Schema.NullOr(
      Schema.Struct({
        name: Schema.String,
        publicWebsite: maybe(Schema.String),
      })
    ),
  }),
});

type Job = (typeof Board.Type)["jobs"][number];

const salaryOf = ({ compensation }: Job) => {
  const salary = compensation?.summaryComponents?.find(
    ({ compensationType }) => compensationType === "Salary"
  );
  return annual(
    salary?.minValue,
    salary?.maxValue,
    salary?.currencyCode,
    salary?.interval?.includes("HOUR") ? "hour" : "year"
  );
};

// `isRemote` is also true for hybrid roles, so it only breaks a tie.
const workplaceOf = ({ isRemote, workplaceType }: Job) =>
  classifyWorkplace(workplaceType ?? "") ?? (isRemote ? "remote" : null);

const OWNER_QUERY =
  "query($name: String!) { organization: organizationFromHostedJobsPageName(organizationHostedJobsPageName: $name) { name publicWebsite } }";

export const ashby: AtsConnector = {
  ats: "ashby",
  find: (html) =>
    matches(
      html,
      /(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/(?!api\/)((?:[\w.-]|%20)+)/giu
    ),
  owner: (board) =>
    fetchJson(
      "https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiOrganizationFromHostedJobsPageName",
      Organization,
      { body: { query: OWNER_QUERY, variables: { name: board } } }
    ).pipe(
      Effect.map(({ data: { organization } }) =>
        organization
          ? {
              name: organization.name,
              website: organization.publicWebsite ?? undefined,
            }
          : undefined
      )
    ),
  postings: (board) =>
    fetchJson(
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
            locations: [
              job.location ?? "",
              ...(job.secondaryLocations ?? []).map(
                ({ location }) => location ?? ""
              ),
            ],
            postedAt: job.publishedAt ?? undefined,
            salary: salaryOf(job),
            title: job.title,
            url: job.jobUrl,
            workplace: workplaceOf(job),
          }))
      )
    ),
};
