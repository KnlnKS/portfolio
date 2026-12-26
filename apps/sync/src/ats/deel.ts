import { Effect, Schema } from "effect";

import { fetchPage, fetchStaying, maybe, missing } from "../http.ts";
import { BOARD_SLUG, incremental, linked, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { JobPosting, jobPostingIn, stated } from "./structured.ts";

const HOST = "https://jobs.deel.com";
const NOT_FOUND = /<title>\s*Job Board Not Found/iu;
const NOT_BOARDS = new Set(["_next", "api", "job-boards"]);

const Posted = Schema.Struct({
  ...JobPosting.fields,
  jobLocation: maybe(
    Schema.Array(
      Schema.Struct({
        address: maybe(
          Schema.Struct({ addressLocality: maybe(Schema.String) })
        ),
      })
    )
  ),
  title: Schema.String,
  url: Schema.String,
});

const jobsOn = Effect.fnUntraced(function* jobsOn(board: string) {
  const site = `${HOST}/${board}`;
  const { html, url } = yield* fetchPage(site);
  const jobs = linked(
    String.raw`jobs\.deel\.com/${board}/job-details/([\da-f-]{36})\b`
  )(html).map((id) => ({ id }));
  const isBoard = url.startsWith(site) && !NOT_FOUND.test(html);
  return jobs.length > 0 || isBoard
    ? jobs
    : yield* missing(site, "No such job board");
});

const boardsIn = linked(
  String.raw`jobs\.deel\.com/(?:job-boards/)?${BOARD_SLUG}`
);

export const deel: AtsConnector = {
  ats: "deel",
  find: (html) => boardsIn(html).filter((board) => !NOT_BOARDS.has(board)),
  postings: incremental(
    "deel",
    jobsOn,
    Effect.fnUntraced(function* detail(board, { id }) {
      const url = `${HOST}/${board}/job-details/${id}/overview`;
      const html = yield* fetchStaying(url, `${HOST}/${board}/`);
      const posted = yield* jobPostingIn(url, html, Posted);
      return {
        ...stated(posted),
        department: "",
        id,
        locations: (posted.jobLocation ?? [])
          .flatMap(({ address }) => address?.addressLocality ?? [])
          .map((place) => unaddressed(place)),
        title: posted.title,
        url: posted.url,
        workplace: null,
      };
    })
  ),
};
