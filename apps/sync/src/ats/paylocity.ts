import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { capture, fetchStaying, fetchText, maybe, parseJson } from "../http.ts";
import { incremental, linked, placeName } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { jobPostingsIn, stated } from "./structured.ts";

const SITE = "https://recruiting.paylocity.com/recruiting/jobs";
const PAGE_DATA = /window\.pageData = (\{.*\});/u;

const Board = Schema.Struct({
  Jobs: Schema.Array(
    Schema.Struct({
      IsRemote: maybe(Schema.Boolean),
      JobId: Schema.Int,
      JobLocation: maybe(
        Schema.Struct({
          City: maybe(Schema.String),
          Country: maybe(Schema.String),
          State: maybe(Schema.String),
        })
      ),
      JobTitle: Schema.String,
      LocationName: maybe(Schema.String),
      PublishedDate: maybe(Schema.String),
    })
  ),
});

export const paylocity: AtsConnector = {
  ats: "paylocity",
  readWithin: "12 minutes",
  find: linked(
    String.raw`recruiting\.paylocity\.com/recruiting/(?:jobs|v2/api/feed/jobs)/(?:(?:all|list)/)?([\da-f-]{36})`
  ),
  postings: incremental(
    "paylocity",
    Effect.fnUntraced(function* jobsOn(board) {
      const url = `${SITE}/All/${board}`;
      const html = yield* fetchStaying(url, url);
      const { Jobs } = yield* capture(url, html, PAGE_DATA).pipe(
        Effect.flatMap(parseJson(url, Board))
      );
      return Jobs.map((job) => ({ ...job, id: String(job.JobId) }));
    }),
    Effect.fnUntraced(function* detail(_board, job) {
      const url = `${SITE}/Details/${job.id}`;
      const html = yield* fetchText(url);
      const { City, Country, State } = job.JobLocation ?? {};
      const address = placeName(City, State, Country);
      return {
        ...stated(jobPostingsIn(html)[0] ?? {}),
        department: "",
        description: load(html)(".job-preview-details").html() ?? "",
        id: job.id,
        locations: [{ address, name: job.LocationName ?? address }],
        postedAt: job.PublishedDate,
        title: job.JobTitle,
        url,
        workplace: job.IsRemote ? "remote" : null,
      };
    })
  ),
};
