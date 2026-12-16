import type { Workplace } from "@portfolio/core/domain";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJsonCached, maybe } from "../http.ts";
import { annual, locatedAt, matches } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";

const NOT_COMPANIES = new Set([
  "api",
  "app",
  "careers",
  "careers-analytics",
  "cdn",
  "www",
]);

const Place = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Schema.String),
  state: maybe(Schema.String),
});

const Amount = maybe(Schema.FiniteFromString);

const Offers = Schema.Struct({
  offers: Schema.Array(
    Schema.Struct({
      careers_url: Schema.String,
      city: maybe(Schema.String),
      country: maybe(Schema.String),
      department: maybe(Schema.String),
      description: maybe(Schema.String),
      hybrid: maybe(Schema.Boolean),
      id: Schema.Number,
      locations: maybe(Schema.Array(Place)),
      published_at: maybe(Schema.String),
      remote: maybe(Schema.Boolean),
      requirements: maybe(Schema.String),
      salary: maybe(
        Schema.Struct({
          currency: maybe(Schema.String),
          max: Amount,
          min: Amount,
          period: maybe(Schema.String),
        })
      ),
      state_name: maybe(Schema.String),
      title: Schema.String,
    })
  ),
});

type Offer = (typeof Offers.Type)["offers"][number];

const placesOf = (offer: Offer) =>
  (offer.locations?.length
    ? offer.locations
    : [{ city: offer.city, country: offer.country, state: offer.state_name }]
  ).map(({ city, country, state }) => locatedAt(city, state, country));

const workplaceOf = ({ hybrid, remote }: Offer): Workplace | null => {
  if (hybrid === true) {
    return "hybrid";
  }
  return remote === true ? "remote" : null;
};

export const recruitee: AtsConnector = {
  ats: "recruitee",
  find: (html) =>
    matches(html, /(?<![\w.-])([a-z0-9][\w-]*)\.recruitee\.com\b/giu).filter(
      (board) => !NOT_COMPANIES.has(board)
    ),
  postings: (board) =>
    fetchJsonCached(`https://${board}.recruitee.com/api/offers/`, Offers).pipe(
      Effect.map(({ offers }) =>
        offers.map((offer) => ({
          department: offer.department ?? "",
          description: `${offer.description ?? ""}${offer.requirements ?? ""}`,
          id: String(offer.id),
          locations: placesOf(offer),
          pay: Arr.fromNullishOr(
            annual(
              offer.salary?.min,
              offer.salary?.max,
              offer.salary?.currency,
              offer.salary?.period
            )
          ),
          postedAt: offer.published_at,
          title: offer.title,
          url: offer.careers_url,
          workplace: workplaceOf(offer),
        }))
      )
    ),
};
