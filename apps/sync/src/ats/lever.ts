import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJsonCached, maybe } from "../http.ts";
import { annual, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Postings = Schema.Array(
  Schema.Struct({
    additional: maybe(Schema.String),
    categories: maybe(
      Schema.Struct({
        allLocations: maybe(Schema.Array(Schema.String)),
        commitment: maybe(Schema.String),
        department: maybe(Schema.String),
        location: maybe(Schema.String),
        team: maybe(Schema.String),
      })
    ),
    createdAt: maybe(Schema.Number),
    description: maybe(Schema.String),
    hostedUrl: Schema.String,
    id: Schema.String,
    lists: maybe(
      Schema.Array(
        Schema.Struct({ content: Schema.String, text: Schema.String })
      )
    ),
    salaryRange: maybe(
      Schema.Struct({
        currency: maybe(Schema.String),
        interval: maybe(Schema.String),
        max: maybe(Schema.Number),
        min: maybe(Schema.Number),
      })
    ),
    text: Schema.String,
    workplaceType: maybe(Schema.String),
  })
);

const descriptionOf = (posting: (typeof Postings.Type)[number]) =>
  [
    posting.description ?? "",
    ...(posting.lists ?? []).map(
      ({ content, text }) => `<h3>${text}</h3><ul>${content}</ul>`
    ),
    posting.additional ?? "",
  ].join("");

const endpoint = (board: string) => {
  const [site, region] = board.split(":").toReversed();
  return `https://api.${region ? "eu." : ""}lever.co/v0/postings/${site}?mode=json`;
};

export const lever: AtsConnector = {
  ats: "lever",
  find: (html) =>
    matches(
      html,
      /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([a-z0-9][\w.-]*)/giu,
      ([, eu, site = ""]) => `${eu ? "eu:" : ""}${site.toLowerCase()}`
    ),
  postings: (board) =>
    fetchJsonCached(endpoint(board), Postings).pipe(
      Effect.map((postings) =>
        postings.map((posting) => ({
          department:
            posting.categories?.department ?? posting.categories?.team ?? "",
          description: descriptionOf(posting),
          employment: posting.categories?.commitment ?? "",
          id: posting.id,
          locations: (
            posting.categories?.allLocations ?? [
              posting.categories?.location ?? "",
            ]
          ).map((place) => unaddressed(place)),
          pay: Arr.fromNullishOr(
            annual(
              posting.salaryRange?.min,
              posting.salaryRange?.max,
              posting.salaryRange?.currency,
              posting.salaryRange?.interval
            )
          ),
          postedAt: posting.createdAt,
          title: posting.text,
          url: posting.hostedUrl,
          workplace: classifyWorkplace(posting.workplaceType ?? ""),
        }))
      )
    ),
};
