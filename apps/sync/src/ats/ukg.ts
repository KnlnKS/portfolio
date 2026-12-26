import { Effect, Schema } from "effect";

import { capture, fetchJson, fetchText, maybe, parseJson } from "../http.ts";
import { incremental, matches, placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const MOST_JOBS = 1000;
const OPPORTUNITY = /CandidateOpportunityDetail\((\{.*\})\);/u;

const Named = maybe(Schema.Struct({ Name: maybe(Schema.String) }));

const Results = Schema.Struct({
  opportunities: Schema.Array(
    Schema.Struct({
      Id: Schema.String,
      JobCategoryName: maybe(Schema.String),
      Locations: maybe(
        Schema.Array(
          Schema.Struct({
            Address: maybe(
              Schema.Struct({
                City: maybe(Schema.String),
                Country: Named,
                State: Named,
              })
            ),
            LocalizedName: maybe(Schema.String),
          })
        )
      ),
      PostedDate: maybe(Schema.String),
      Title: Schema.String,
    })
  ),
});

const Opportunity = Schema.Struct({ Description: maybe(Schema.String) });

export const ukg: AtsConnector = {
  ats: "ukg",
  find: (html) =>
    matches(
      html,
      /(recruiting\d?\.ultipro\.(?:com|ca)\/\w+\/JobBoard\/[\da-f-]{36})/giu
    ),
  postings: incremental(
    "ukg",
    (board) =>
      fetchJson(`https://${board}/JobBoardView/LoadSearchResults`, Results, {
        body: { opportunitySearch: { Skip: 0, Top: MOST_JOBS } },
      }).pipe(
        Effect.map(({ opportunities }) =>
          opportunities.map((job) => ({ ...job, id: job.Id }))
        )
      ),
    Effect.fnUntraced(function* detail(board, job) {
      const url = `https://${board}/OpportunityDetail?opportunityId=${job.id}`;
      const { Description } = yield* fetchText(url).pipe(
        Effect.flatMap((html) => capture(url, html, OPPORTUNITY)),
        Effect.flatMap(parseJson(url, Opportunity))
      );
      return {
        department: job.JobCategoryName ?? "",
        description: Description ?? "",
        id: job.id,
        locations: (job.Locations ?? []).map(({ Address, LocalizedName }) => {
          const address = placeName(
            Address?.City,
            Address?.State?.Name,
            Address?.Country?.Name
          );
          return { address, name: address || (LocalizedName ?? "") };
        }),
        pay: [],
        postedAt: job.PostedDate,
        title: job.Title,
        url,
        workplace: null,
      };
    })
  ),
};
