import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, maybe, missing } from "../http.ts";
import { annual, matches, placeName, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const UNKNOWN_COMPANY = 401;

const Ads = Schema.Struct({
  jobAdDetails: Schema.Array(
    Schema.Struct({
      country: maybe(Schema.String),
      department: maybe(Schema.String),
      description: maybe(Schema.String),
      employmentType: maybe(Schema.String),
      id: Schema.String,
      payTransparencyMaxSalary: maybe(Schema.Number),
      payTransparencyMinSalary: maybe(Schema.Number),
      payTransparencySalaryCurrency: maybe(Schema.String),
      payTransparencySalaryPayPeriod: maybe(Schema.String),
      publishedAt: maybe(Schema.String),
      site: maybe(Schema.String),
      title: Schema.String,
      workspaceType: maybe(Schema.String),
    })
  ),
});

export const hibob: AtsConnector = {
  ats: "hibob",
  find: (html) =>
    matches(html, /(?<![\w.-])([a-z0-9][\w-]*)\.careers\.hibob\.com\b/giu),
  postings: (board) => {
    const site = `https://${board}.careers.hibob.com`;
    const url = `${site}/api/job-ad`;
    return fetchJson(url, Ads, { headers: { companyidentifier: board } }).pipe(
      Effect.catchIf(
        ({ status }) => status === UNKNOWN_COMPANY,
        (refused) => Effect.fail(missing(url, refused))
      ),
      Effect.map(({ jobAdDetails }) =>
        jobAdDetails.map((ad) => ({
          department: ad.department ?? "",
          description: ad.description ?? "",
          employment: ad.employmentType ?? "",
          id: ad.id,
          locations: [unaddressed(placeName(ad.site, ad.country))],
          pay: Arr.fromNullishOr(
            annual(
              ad.payTransparencyMinSalary,
              ad.payTransparencyMaxSalary,
              ad.payTransparencySalaryCurrency,
              ad.payTransparencySalaryPayPeriod
            )
          ),
          postedAt: ad.publishedAt,
          title: ad.title,
          url: `${site}/jobs/${ad.id}`,
          workplace: classifyWorkplace(ad.workspaceType ?? ""),
        }))
      )
    );
  },
};
