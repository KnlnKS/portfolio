import { classifyWorkplace } from "@portfolio/core/classify";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, maybe } from "../http.ts";
import {
  BOARD_SLUG,
  annual,
  incremental,
  matches,
  placeName,
} from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const PORTALS = "https://jobs.leapsome.com";
const API = `${PORTALS}/api/ats/public/portal`;

const Listed = Schema.Struct({
  _id: Schema.String,
  compensationTiers: maybe(
    Schema.Array(
      Schema.Struct({
        currency: maybe(Schema.String),
        interval: maybe(Schema.String),
        max: maybe(Schema.Number),
        min: maybe(Schema.Number),
      })
    )
  ),
  departmentName: maybe(Schema.String),
  employmentType: maybe(Schema.String),
  externalTitle: Schema.String,
  locationName: maybe(Schema.String),
  locationType: maybe(Schema.String),
  publicSlug: Schema.String,
  publishedAt: maybe(Schema.String),
});

const Portal = Schema.Struct({
  data: Schema.Struct({ postings: Schema.Array(Listed) }),
});

const Opening = Schema.Struct({
  data: Schema.Struct({
    posting: Schema.Struct({
      description: maybe(Schema.String),
      location: maybe(
        Schema.Struct({
          administrativeDivision: maybe(Schema.String),
          city: maybe(Schema.String),
          country: maybe(Schema.String),
        })
      ),
    }),
    sharedClosingText: maybe(Schema.String),
    sharedOpeningText: maybe(Schema.String),
  }),
});

type Item = typeof Listed.Type & { readonly id: string };

const detail = (board: string, listed: Item) =>
  fetchJson(`${API}/${board}/postings/${listed.id}`, Opening).pipe(
    Effect.map(
      ({ data: { posting, sharedClosingText, sharedOpeningText } }) => ({
        department: listed.departmentName ?? "",
        description: [sharedOpeningText, posting.description, sharedClosingText]
          .filter(Boolean)
          .join(""),
        employment: listed.employmentType ?? "",
        id: listed.id,
        locations: [
          {
            address: placeName(
              posting.location?.city,
              posting.location?.administrativeDivision,
              posting.location?.country
            ),
            name: listed.locationName ?? "",
          },
        ],
        pay: (listed.compensationTiers ?? []).flatMap((tier) =>
          Arr.fromNullishOr(
            annual(tier.min, tier.max, tier.currency, tier.interval)
          )
        ),
        postedAt: listed.publishedAt,
        title: listed.externalTitle,
        url: `${PORTALS}/${board}/jobs/${listed.publicSlug}`,
        workplace: classifyWorkplace(listed.locationType ?? ""),
      })
    )
  );

export const leapsome: AtsConnector = {
  ats: "leapsome",
  find: (html) =>
    matches(
      html,
      new RegExp(
        String.raw`jobs\.leapsome\.com/(?!api/|app/|img/)${BOARD_SLUG}`,
        "giu"
      )
    ),
  postings: incremental(
    "leapsome",
    (board) =>
      fetchJson(`${API}/${board}`, Portal).pipe(
        Effect.map(({ data }) =>
          data.postings.map((listed) => ({ ...listed, id: listed._id }))
        )
      ),
    detail
  ),
};
