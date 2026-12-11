import { Array as Arr, Effect, Schema } from "effect";

import { broken, fetchStaying, maybe, missing, parseJson } from "../http.ts";
import {
  BOARD_SLUG,
  annual,
  incremental,
  matches,
  unaddressed,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const HOST = "https://jobs.deel.com";
const NOT_BOARDS = new Set(["_next", "api", "job-boards"]);
const STRUCTURED =
  /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu;
const JOB_ID = /\/job-details\/([\da-f-]{36})\b/u;

const Listed = Schema.Struct({
  "@type": Schema.Literal("ItemList"),
  itemListElement: Schema.Array(Schema.Struct({ url: Schema.String })),
});

const Posted = Schema.Struct({
  "@type": Schema.Literal("JobPosting"),
  baseSalary: maybe(
    Schema.Struct({
      currency: maybe(Schema.String),
      value: maybe(
        Schema.Struct({
          maxValue: maybe(Schema.Number),
          minValue: maybe(Schema.Number),
          unitText: maybe(Schema.String),
        })
      ),
    })
  ),
  datePosted: maybe(Schema.String),
  description: maybe(Schema.String),
  employmentType: maybe(Schema.Array(Schema.String)),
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

const structured =
  <A>(url: string, schema: Schema.Codec<A, unknown>) =>
  (html: string) =>
    Effect.forEach([...html.matchAll(STRUCTURED)], ([, json = ""]) =>
      parseJson(url, schema)(json).pipe(Effect.option)
    ).pipe(Effect.map(Arr.getSomes));

const boardPage = (board: string) => {
  const url = `${HOST}/${board}`;
  return fetchStaying(url, url).pipe(
    Effect.filterOrFail(
      (html) => !/<title>\s*Job Board Not Found/iu.test(html),
      () => missing(url, "No such job board")
    )
  );
};

export const deel: AtsConnector = {
  ats: "deel",
  find: (html) =>
    matches(
      html,
      new RegExp(
        String.raw`jobs\.deel\.com/(?:job-boards/)?${BOARD_SLUG}`,
        "giu"
      )
    ).filter((board) => !NOT_BOARDS.has(board)),
  postings: incremental(
    "deel",
    (board) =>
      boardPage(board).pipe(
        Effect.flatMap(structured(`${HOST}/${board}`, Listed)),
        Effect.map((lists) =>
          lists
            .flatMap(({ itemListElement }) => itemListElement)
            .flatMap(({ url }) => {
              const id = JOB_ID.exec(url)?.[1];
              return id ? [{ id, url }] : [];
            })
        )
      ),
    (board, listed) =>
      fetchStaying(listed.url, `${HOST}/${board}/`).pipe(
        Effect.flatMap(structured(listed.url, Posted)),
        Effect.flatMap(([posted]) =>
          posted
            ? Effect.succeed(posted)
            : Effect.fail(broken(listed.url, "The job page describes no job"))
        ),
        Effect.map((posted) => {
          const salary = posted.baseSalary;
          return {
            department: "",
            description: posted.description ?? "",
            employment: (posted.employmentType ?? []).join(", "),
            id: listed.id,
            locations: (posted.jobLocation ?? [])
              .flatMap(({ address }) => address?.addressLocality ?? [])
              .map((place) => unaddressed(place)),
            pay: Arr.fromNullishOr(
              annual(
                salary?.value?.minValue,
                salary?.value?.maxValue,
                salary?.currency,
                salary?.value?.unitText
              )
            ),
            postedAt: posted.datePosted,
            title: posted.title,
            url: posted.url,
            workplace: null,
          };
        })
      )
  ),
};
