import type { Workplace } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { fetchStaying, maybe, parseJson } from "../http.ts";
import { incremental, matches, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const Place = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Schema.String),
  state: maybe(Schema.String),
});

const List = Schema.Struct({
  result: Schema.Array(
    Schema.Struct({
      atsLocation: maybe(Place),
      departmentLabel: maybe(Schema.String),
      employmentStatusLabel: maybe(Schema.String),
      id: Schema.String,
      isRemote: maybe(Schema.Boolean),
      jobOpeningName: Schema.String,
      location: maybe(Place),
      locationType: maybe(Schema.String),
    })
  ),
});

const Detail = Schema.Struct({
  result: Schema.Struct({
    jobOpening: Schema.Struct({
      datePosted: maybe(Schema.String),
      description: maybe(Schema.String),
    }),
  }),
});

type Opening = (typeof List.Type)["result"][number];

const WORKPLACES: Readonly<Record<string, Workplace>> = {
  "0": "onsite",
  "1": "remote",
  "2": "hybrid",
};

const site = (board: string) => `https://${board}.bamboohr.com/careers`;

const fetchOwn = <A>(
  board: string,
  url: string,
  schema: Schema.Codec<A, unknown>
) =>
  fetchStaying(url, site(board)).pipe(Effect.flatMap(parseJson(url, schema)));

const placeOf = ({ atsLocation, location }: Opening) =>
  [location, atsLocation]
    .map((place) =>
      [
        ...new Set([place?.city, place?.state, place?.country].filter(Boolean)),
      ].join(", ")
    )
    .find(Boolean) ?? "";

const workplaceOf = ({ isRemote, locationType }: Opening) =>
  WORKPLACES[locationType ?? ""] ?? (isRemote ? "remote" : null);

export const bamboohr: AtsConnector = {
  ats: "bamboohr",
  find: (html) =>
    matches(
      html,
      /(?<![\w.-])(?!www\.)([a-z0-9][\w-]*)\.bamboohr\.com\/(?:careers|jobs)/giu
    ),
  postings: incremental(
    "bamboohr",
    (board) =>
      fetchOwn(board, `${site(board)}/list`, List).pipe(
        Effect.map(({ result }) => result)
      ),
    (board, opening) =>
      fetchOwn(board, `${site(board)}/${opening.id}/detail`, Detail).pipe(
        Effect.map(({ result: { jobOpening } }) => ({
          department: opening.departmentLabel ?? "",
          description: jobOpening.description ?? "",
          employment: opening.employmentStatusLabel ?? "",
          id: opening.id,
          locations: [unaddressed(placeOf(opening))],
          pay: [],
          postedAt: jobOpening.datePosted,
          title: opening.jobOpeningName,
          url: `${site(board)}/${opening.id}`,
          workplace: workplaceOf(opening),
        }))
      )
  ),
};
