import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { companiesAt, placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { annual } from "./stated-pay.ts";

const Postings = Schema.Struct({
  data: Schema.Array(
    Schema.Struct({
      benefits: maybe(Schema.String),
      compensation_currency: maybe(Schema.String),
      compensation_frequency: maybe(Schema.String),
      compensation_maximum: maybe(Schema.Number),
      compensation_minimum: maybe(Schema.Number),
      compensation_visible: maybe(Schema.Boolean),
      description: maybe(Schema.String),
      id: Schema.String,
      job: maybe(
        Schema.Struct({
          department: maybe(Schema.Struct({ name: maybe(Schema.String) })),
        })
      ),
      key_responsibilities: maybe(Schema.String),
      location: maybe(
        Schema.Struct({
          city: maybe(Schema.String),
          name: maybe(Schema.String),
          province: maybe(Schema.String),
        })
      ),
      skills_knowledge_expertise: maybe(Schema.String),
      title: Schema.String,
      url: Schema.String,
      workplace_type: maybe(Schema.String),
    })
  ),
});

export const pinpoint: AtsConnector = {
  ats: "pinpoint",
  find: companiesAt(String.raw`pinpointhq\.com`),
  postings: (board) =>
    fetchJson(`https://${board}.pinpointhq.com/postings.json`, Postings).pipe(
      Effect.map(({ data }) =>
        data.map((job) => ({
          department: job.job?.department?.name ?? "",
          description: [
            job.description,
            job.key_responsibilities,
            job.skills_knowledge_expertise,
            job.benefits,
          ].join("<p>"),
          id: job.id,
          locations: [
            {
              address: placeName(job.location?.city, job.location?.province),
              name: placeName(
                job.location?.city,
                job.location?.province,
                job.location?.name
              ),
            },
          ],
          pay: job.compensation_visible
            ? annual(
                job.compensation_minimum,
                job.compensation_maximum,
                job.compensation_currency,
                job.compensation_frequency
              )
            : [],
          title: job.title,
          url: job.url,
          workplace: classifyWorkplace(job.workplace_type ?? ""),
        }))
      )
    ),
};
