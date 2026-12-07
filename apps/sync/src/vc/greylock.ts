import { STATUSES } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    status: maybe(Schema.String),
    tagline: maybe(Schema.String),
    website: maybe(Schema.String),
  })
);

export const greylock: VcConnector = {
  investor: investor("Greylock", "https://greylock.com"),
  portfolio: sanity(
    "uz672vkd",
    `*[_type=="portfolioCompany"]{name,status,website,tagline}`,
    Companies
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ name, status, tagline, website }) => ({
        description: tagline ?? undefined,
        name,
        status: STATUSES.find((known) => known === status?.toLowerCase()),
        website: website ?? undefined,
      }))
    )
  ),
};
