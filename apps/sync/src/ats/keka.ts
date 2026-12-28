import { Effect, Schema } from "effect";

import { fetchText, maybe, missing, parseJson } from "../http.ts";
import { companiesAt, locatedAt } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Jobs = Schema.Array(
  Schema.Struct({
    departmentName: maybe(Schema.String),
    description: maybe(Schema.String),
    id: Schema.Int,
    jobLocations: maybe(
      Schema.Array(
        Schema.Struct({
          city: maybe(Schema.String),
          countryName: maybe(Schema.String),
          name: maybe(Schema.String),
          state: maybe(Schema.String),
        })
      )
    ),
    publishedOn: maybe(Schema.String),
    title: Schema.String,
  })
);

const INDIA = "IN";

export const keka: AtsConnector = {
  ats: "keka",
  find: companiesAt(String.raw`keka\.com`),
  postings: (board) => {
    const site = `https://${board}.keka.com/careers`;
    const url = `${site}/api/jobs/default/active`;
    return fetchText(url).pipe(
      Effect.filterOrFail(
        (text) => !text.startsWith("<"),
        () => missing(site, "No such company")
      ),
      Effect.flatMap(parseJson(url, Jobs)),
      Effect.map((jobs) =>
        jobs.map((job) => ({
          department: job.departmentName ?? "",
          description: job.description ?? "",
          id: String(job.id),
          locations: (job.jobLocations ?? []).map(
            ({ city, countryName, name, state }) =>
              locatedAt(city ?? name, state, countryName ?? INDIA)
          ),
          pay: [],
          postedAt: job.publishedOn,
          title: job.title,
          url: `${site}/jobdetails/${job.id}`,
          workplace: null,
        }))
      )
    );
  },
};
