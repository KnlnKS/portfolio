import { Effect, Schema } from "effect";
import { decodeHTML } from "entities";

import {
  SentAgainAfter,
  fetchText,
  maybe,
  missing,
  parseJson,
} from "../http.ts";
import { incremental, locatedAt, matches, subdomain } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const LISTED = /<input\b[^>]*?\bvalue="([^"]*)"[^>]*?\bid="jobs"/u;
const SHOWN = /\bjobs = JSON\.parse\('([^']*)'\)/u;
const ESCAPED = /\\(?:x([\da-f]{2})|(.))/giu;

const unescaped = (script: string) =>
  script.replaceAll(
    ESCAPED,
    (_escape, code: string | undefined, symbol: string) =>
      code ? String.fromCodePoint(Number.parseInt(code, 16)) : symbol
  );

const Jobs = Schema.Array(
  Schema.Struct({
    City: maybe(Schema.String),
    Country: maybe(Schema.String),
    Date_Opened: maybe(Schema.String),
    Job_Description: maybe(Schema.String),
    Posting_Title: Schema.String,
    Remote_Job: maybe(Schema.Boolean),
    State: maybe(Schema.String),
    id: Schema.String,
  })
);

const jobsIn = Effect.fnUntraced(function* jobsIn(
  url: string,
  written: RegExp,
  decoded: (jobs: string) => string
) {
  const html = yield* fetchText(url).pipe(
    Effect.provideService(SentAgainAfter, "5 seconds")
  );
  const jobs = written.exec(html)?.[1];
  return jobs === undefined
    ? yield* missing(url, "Nothing here: the page names no jobs")
    : yield* parseJson(url, Jobs)(decoded(jobs));
});

const BOARD = new RegExp(
  String.raw`${subdomain()}(\.zohorecruit\.(?:com\.au|ca|com|eu|in))(?:/jobs/(\w+))?`,
  "giu"
);

export const zoho: AtsConnector = {
  ats: "zoho",
  readWithin: "12 minutes",
  find: (html) =>
    matches(
      html,
      BOARD,
      ([, company = "", host = "", site = "Careers"]) =>
        `${(company + host).toLowerCase()}/jobs/${site}`
    ).filter((board) => !board.startsWith("www.")),
  postings: incremental(
    "zoho",
    (board) => jobsIn(`https://${board}`, LISTED, decodeHTML),
    Effect.fnUntraced(function* detail(board, listed) {
      const url = `https://${board}/${listed.id}`;
      const [job = listed] = yield* listed.Job_Description
        ? Effect.succeed([listed])
        : jobsIn(url, SHOWN, unescaped);
      return {
        department: "",
        description: job.Job_Description ?? "",
        id: listed.id,
        locations: [locatedAt(job.City, job.State, job.Country)],
        pay: [],
        postedAt: job.Date_Opened,
        title: listed.Posting_Title,
        url,
        workplace: job.Remote_Job ? "remote" : null,
      };
    })
  ),
};
