import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import { companiesAt, incremental, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const API = "https://api.inhire.app/job-posts/public/pages";
const Listed = Schema.Struct({
  displayName: Schema.String,
  jobId: Schema.String,
  location: maybe(Schema.String),
  workplaceType: maybe(Schema.String),
});

const Pages = Schema.Struct({ jobsPage: Schema.Array(Listed) });

const Page = Schema.Struct({
  description: maybe(Schema.String),
  publishedAt: maybe(Schema.String),
});

const as = (board: string) => ({ headers: { "x-tenant": board } });

export const inhire: AtsConnector = {
  ats: "inhire",
  find: companiesAt(String.raw`inhire\.app`),
  postings: incremental(
    "inhire",
    (board) =>
      fetchJson(API, Pages, as(board)).pipe(
        Effect.map(({ jobsPage }) =>
          jobsPage.map((job) => ({ ...job, id: job.jobId }))
        )
      ),
    Effect.fnUntraced(function* detail(board, job) {
      const { description, publishedAt } = yield* fetchJson(
        `${API}/${job.id}`,
        Page,
        as(board)
      );
      return {
        department: "",
        description: description ?? "",
        id: job.id,
        locations: [unaddressed(job.location ?? "")],
        pay: [],
        postedAt: publishedAt,
        title: job.displayName,
        url: `https://${board}.inhire.app/vagas/${job.id}`,
        workplace: classifyWorkplace(job.workplaceType ?? ""),
      };
    })
  ),
};
