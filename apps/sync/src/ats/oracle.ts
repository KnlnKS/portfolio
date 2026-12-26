import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";

import { fetchJson, fetchMatch, maybe, paged } from "../http.ts";
import { incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const JOBS_A_PAGE = 200;
const SITE_NUMBER = /\bsiteNumber=(\w+)/u;
const IN_ENGLISH = { headers: { "ora-irc-language": "en" } };

const Search = Schema.Struct({
  items: Schema.Tuple([
    Schema.Struct({
      TotalJobsCount: Schema.Int,
      requisitionList: Schema.Array(
        Schema.Struct({
          Id: Schema.String,
          PostedDate: maybe(Schema.String),
          PrimaryLocation: maybe(Schema.String),
          Title: Schema.String,
          WorkplaceType: maybe(Schema.String),
          secondaryLocations: maybe(
            Schema.Array(Schema.Struct({ Name: maybe(Schema.String) }))
          ),
        })
      ),
    }),
  ]),
});

const Details = Schema.Struct({
  items: Schema.Array(
    Schema.Struct({
      ExternalDescriptionStr: maybe(Schema.String),
      ExternalQualificationsStr: maybe(Schema.String),
      ExternalResponsibilitiesStr: maybe(Schema.String),
    })
  ),
});

const siteOf = (board: string) => {
  const [host = "", name = ""] = board.split("/");
  return {
    api: `https://${host}/hcmRestApi/resources/latest`,
    page: `https://${host}/hcmUI/CandidateExperience/en/sites/${name}`,
  };
};

const jobsOn = Effect.fnUntraced(function* jobsOn(board: string) {
  const { api, page: home } = siteOf(board);
  const site = yield* fetchMatch(home, SITE_NUMBER);
  const pages = yield* paged(
    (page) =>
      fetchJson(
        `${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${site},limit=${JOBS_A_PAGE},offset=${page * JOBS_A_PAGE}`,
        Search,
        IN_ENGLISH
      ).pipe(Effect.map(({ items: [found] }) => found)),
    ({ TotalJobsCount }) => TotalJobsCount / JOBS_A_PAGE
  );
  return pages.flatMap(({ requisitionList }) =>
    requisitionList.map((job) => ({ ...job, id: job.Id, site }))
  );
});

export const oracle: AtsConnector = {
  ats: "oracle",
  readWithin: "12 minutes",
  find: (html) =>
    matches(
      html,
      /(?<![\w.-])([a-z0-9][\w.-]*\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[\w-]+\/sites\/([\w-]+)/giu,
      ([, host = "", site = ""]) => `${host.toLowerCase()}/${site}`
    ),
  postings: incremental(
    "oracle",
    jobsOn,
    Effect.fnUntraced(function* detail(board, job) {
      const { api, page } = siteOf(board);
      const { items } = yield* fetchJson(
        `${api}/recruitingCEJobRequisitionDetails?onlyData=true&expand=all&finder=ById;Id=%22${job.id}%22,siteNumber=${job.site}`,
        Details,
        IN_ENGLISH
      );
      const [about] = items;
      return {
        department: "",
        description: [
          about?.ExternalDescriptionStr,
          about?.ExternalResponsibilitiesStr,
          about?.ExternalQualificationsStr,
        ].join("<p>"),
        id: job.id,
        locations: [
          job.PrimaryLocation,
          ...(job.secondaryLocations ?? []).map(({ Name }) => Name),
        ].map((name = "") => unaddressed(name)),
        pay: [],
        postedAt: job.PostedDate,
        title: job.Title,
        url: `${page}/job/${job.id}`,
        workplace: classifyWorkplace(job.WorkplaceType ?? ""),
      };
    })
  ),
};
