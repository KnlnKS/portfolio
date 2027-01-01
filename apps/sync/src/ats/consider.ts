import { Effect, Schema } from "effect";

import { broken } from "../http.ts";
import { isWithin } from "../url.ts";
import type { ConsiderListing } from "../vc/connector.ts";
import { ConsiderBoards, considerJobs } from "../vc/consider.ts";
import { paradigmBoard } from "../vc/paradigm.ts";
import { placeName, unaddressed } from "./connector.ts";
import type { AtsConnector, Posting } from "./connector.ts";

const sources: Readonly<Record<string, ConsiderListing>> = {
  "revolut.com": { ...paradigmBoard, company: "Revolut" },
};

const Job = Schema.Struct({
  applicationWindow: Schema.Struct({ status: Schema.String }),
  applyUrl: Schema.String,
  companyDomain: Schema.String,
  companyId: Schema.String,
  departments: Schema.Array(Schema.String),
  hybrid: Schema.Boolean,
  jobId: Schema.NonEmptyString,
  locations: Schema.Array(Schema.String),
  remote: Schema.Boolean,
  timeStamp: Schema.String,
  title: Schema.String,
});

const Jobs = Schema.Struct({ jobs: Schema.Array(Job) });
const REMOTE = " - Remote, ";

const openings = (job: typeof Job.Type): readonly Posting[] => {
  const url = URL.parse(job.applyUrl);
  if (
    job.applicationWindow.status !== "accepting" ||
    url?.protocol !== "https:" ||
    !isWithin(url.href, job.companyDomain) ||
    !url.pathname.split("/").includes(job.jobId)
  ) {
    return [];
  }
  const split = job.locations.some((name) => name.includes(REMOTE));
  const groups = Map.groupBy(job.locations, (name) =>
    split ? name.includes(REMOTE) : job.remote
  );
  const office = job.hybrid ? "hybrid" : "onsite";
  return [...groups].map(([remote, locations]) => ({
    department: job.departments.join(", "),
    description: "",
    id: job.jobId,
    locations: locations.map((name) =>
      unaddressed(placeName(...name.split(REMOTE)))
    ),
    pay: [],
    postedAt: job.timeStamp,
    requisition: job.jobId,
    title: job.title,
    url: url.href,
    workplace: remote ? "remote" : office,
  }));
};

export const consider: AtsConnector = {
  ats: "consider",
  backup: true,
  datesJobs: true,
  find: () => [],
  postings: Effect.fnUntraced(function* postings(domain) {
    const source = sources[domain];
    if (!source) {
      return yield* broken(
        domain,
        "No verified investor board for this employer"
      );
    }
    const { jobs } = yield* considerJobs(source, Jobs, 1000).pipe(
      Effect.provide(ConsiderBoards.layer)
    );
    return jobs.flatMap((job) =>
      job.companyDomain === domain && job.companyId === source.company
        ? openings(job)
        : []
    );
  }),
};
