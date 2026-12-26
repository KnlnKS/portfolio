import { classifyWorkplace } from "@portfolio/core/workplace";
import { Effect, Schema } from "effect";

import { fetchJsonCached, maybe } from "../http.ts";
import { matches, unaddressed } from "./connector.ts";
import type { AtsConnector, Location } from "./connector.ts";
import { annual } from "./stated-pay.ts";

const Postings = Schema.Array(
  Schema.Struct({
    additional: maybe(Schema.String),
    categories: maybe(
      Schema.Struct({
        allLocations: maybe(Schema.Array(Schema.String)),
        department: maybe(Schema.String),
        location: maybe(Schema.String),
        team: maybe(Schema.String),
      })
    ),
    country: maybe(Schema.String),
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

const LISTS_PLACES = /[/;&]|\b(?:and|or)\b/iu;

const locationsOf = ({
  categories,
  country,
}: (typeof Postings.Type)[number]): readonly Location[] => {
  const names = categories?.allLocations ?? [categories?.location ?? ""];
  return names.length === 1 && country && !LISTS_PLACES.test(names[0] ?? "")
    ? names.map((name) => ({ address: "", country, name }))
    : names.map((name) => unaddressed(name));
};

const endpoint = (board: string) => {
  const [site, region] = board.split(":").toReversed();
  return `https://api.${region ? "eu." : ""}lever.co/v0/postings/${site}?mode=json`;
};

export const lever: AtsConnector = {
  ats: "lever",
  keepsLast: true,
  find: (html) =>
    matches(
      html,
      /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([a-z0-9][\w.-]*)/giu,
      ([, eu, site = ""]) => `${eu ? "eu:" : ""}${site}`
    ),
  postings: (board) =>
    fetchJsonCached(endpoint(board), Postings).pipe(
      Effect.map((postings) =>
        postings.map((posting) => ({
          department:
            posting.categories?.department ?? posting.categories?.team ?? "",
          description: descriptionOf(posting),
          id: posting.id,
          locations: locationsOf(posting),
          pay: annual(
            posting.salaryRange?.min,
            posting.salaryRange?.max,
            posting.salaryRange?.currency,
            posting.salaryRange?.interval
          ),
          postedAt: posting.createdAt,
          team: posting.categories?.team,
          title: posting.text,
          url: posting.hostedUrl,
          workplace: classifyWorkplace(posting.workplaceType ?? ""),
        }))
      )
    ),
};
