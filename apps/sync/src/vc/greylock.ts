import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    name: Schema.String,
    tagline: maybe(Schema.String),
    website: maybe(Schema.String),
  })
);

export const greylock: VcConnector = {
  investor: investor("Greylock", "https://greylock.com"),
  portfolio: sanity(
    "uz672vkd",
    `*[_type=="portfolioCompany"]{name,website,tagline}`,
    Companies
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ name, tagline, website }) => ({
        description: tagline ?? undefined,
        name,
        website: website ?? undefined,
      }))
    )
  ),
};
