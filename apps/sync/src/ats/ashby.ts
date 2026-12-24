import { classifyWorkplace } from "@portfolio/core/classify";
import { Effect, Schema } from "effect";

import {
  capture,
  fetchJsonCached,
  fetchText,
  isMissing,
  maybe,
  missing,
  parseJson,
} from "../http.ts";
import {
  annual,
  incremental,
  matches,
  placeName,
  unaddressed,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { JobPosting, jobPostingIn, stated } from "./structured.ts";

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
            Schema.Struct({
              components: maybe(Components),
              title: maybe(Schema.String),
            })
          ),
        })
      ),
      department: maybe(Schema.String),
      descriptionHtml: maybe(Schema.String),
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

const Page = Schema.Struct({
  jobBoard: maybe(
    Schema.Struct({
      jobPostings: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          locationName: maybe(Schema.String),
          secondaryLocations: maybe(
            Schema.Array(Schema.Struct({ locationName: maybe(Schema.String) }))
          ),
          title: Schema.String,
          workplaceType: maybe(Schema.String),
        })
      ),
    })
  ),
  organization: maybe(Schema.Struct({ publicWebsite: maybe(Schema.String) })),
});
const PAGE_DATA = /window\.__appData = (\{.*\});$/mu;

type Job = (typeof Board.Type)["jobs"][number];

const payOf = ({ compensation }: Job) =>
  (compensation?.compensationTiers ?? []).flatMap(
    ({ components, title: label = "" }) => {
      const salary = components?.find(
        ({ compensationType }) => compensationType === "Salary"
      );
      const pay = annual(
        salary?.minValue,
        salary?.maxValue,
        salary?.currencyCode,
        salary?.interval
      );
      return pay ? [{ ...pay, label }] : [];
    }
  );

const locationOf = ({ address, location }: typeof Spot.Type) => {
  const postal = address?.postalAddress;
  return {
    address: placeName(
      postal?.addressLocality,
      postal?.addressRegion,
      postal?.addressCountry
    ),
    name: location ?? "",
  };
};

const workplaceOf = ({ isRemote, workplaceType }: Job) =>
  classifyWorkplace(workplaceType ?? "") ?? (isRemote ? "remote" : null);

const siteOf = (board: string) => `https://jobs.ashbyhq.com/${board}`;

const pageOf = (board: string) => {
  const url = siteOf(board);
  return fetchText(url).pipe(
    Effect.flatMap((html) => capture(url, html, PAGE_DATA)),
    Effect.flatMap(parseJson(url, Page))
  );
};

const onPage = incremental(
  "ashby",
  (board) =>
    pageOf(board).pipe(
      Effect.flatMap(({ jobBoard }) =>
        jobBoard
          ? Effect.succeed(jobBoard.jobPostings)
          : Effect.fail(missing(siteOf(board), "No such job board"))
      )
    ),
  (board, job) => {
    const url = `${siteOf(board)}/${job.id}`;
    return fetchText(url).pipe(
      Effect.flatMap(jobPostingIn(url, JobPosting)),
      Effect.map((posted) => ({
        ...stated(posted),
        department: "",
        id: job.id,
        locations: [job, ...(job.secondaryLocations ?? [])].map(
          ({ locationName }) => unaddressed(locationName ?? "")
        ),
        title: job.title,
        url,
        workplace: classifyWorkplace(job.workplaceType ?? ""),
      }))
    );
  }
);

export const ashby: AtsConnector = {
  ats: "ashby",
  keepsLast: true,
  find: (html) =>
    matches(
      html,
      /(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/(?!api\/)((?:[\w.-]|%20)+)/giu
    ),
  vouching: (board) =>
    pageOf(board).pipe(
      Effect.map(({ organization }) => organization?.publicWebsite ?? "")
    ),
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
            id: job.id,
            locations: [job, ...(job.secondaryLocations ?? [])].map(locationOf),
            pay: payOf(job),
            postedAt: job.publishedAt,
            team: job.team,
            title: job.title,
            url: job.jobUrl,
            workplace: workplaceOf(job),
          }))
      ),
      Effect.catchIf(isMissing, () => onPage(board))
    ),
};
