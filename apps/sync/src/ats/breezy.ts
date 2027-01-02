import type { Workplace } from "@portfolio/core/domain";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchJsonCached, maybe } from "../http.ts";
import { companiesAt, placeName, unaddressed } from "./connector.ts";
import type { AtsConnector } from "./connector.ts";
import { statedPay } from "./stated-pay.ts";

const Named = Schema.Struct({ name: maybe(Schema.String) });

const Place = Schema.Struct({
  city: maybe(Schema.String),
  country: maybe(Named),
  is_remote: maybe(Schema.Boolean),
  name: maybe(Schema.String),
  remote_details: maybe(Schema.Struct({ value: maybe(Schema.String) })),
  state: maybe(Named),
});

const Positions = Schema.Array(
  Schema.Struct({
    department: maybe(Schema.String),
    description: maybe(Schema.String),
    id: Schema.String,
    location: maybe(Place),
    locations: maybe(Schema.Array(Place)),
    name: Schema.String,
    published_date: maybe(Schema.String),
    salary: maybe(Schema.String),
    url: Schema.String,
  })
);

type Spot = typeof Place.Type;

const locationsOf = ({ city, country, name, state }: Spot) =>
  (city ?? "")
    .split("/")
    .map((town) =>
      unaddressed(
        placeName(town.trim(), state?.name, country?.name) || (name ?? "")
      )
    );

const workplaceOf = (spot: Spot | undefined): Workplace | null => {
  const arranged = spot?.remote_details?.value ?? "";
  if (arranged.startsWith("hybrid")) {
    return "hybrid";
  }
  return arranged.startsWith("remote") || spot?.is_remote === true
    ? "remote"
    : null;
};

export const breezy: AtsConnector = {
  ats: "breezy",
  datesJobs: true,
  find: companiesAt(String.raw`breezy\.hr`),
  postings: (board) =>
    fetchJsonCached(
      `https://${board}.breezy.hr/json?verbose=true`,
      Positions
    ).pipe(
      Effect.map((positions) =>
        positions.map((position) => ({
          department: position.department ?? "",
          description: position.description ?? "",
          id: position.id,
          locations: (position.locations?.length
            ? position.locations
            : Arr.fromNullishOr(position.location)
          ).flatMap(locationsOf),
          pay: statedPay(position.salary ?? ""),
          postedAt: position.published_date,
          title: position.name,
          url: position.url,
          workplace: workplaceOf(position.location),
        }))
      )
    ),
};
