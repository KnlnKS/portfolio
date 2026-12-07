import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    description: maybe(Schema.String),
    name: Schema.String,
    website: maybe(Schema.String),
  })
);

export const lightspeed: VcConnector = {
  investor: investor("Lightspeed", "https://lsvp.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = yield* sanity(
      "o3nypcvy",
      `*[_type=="company" && !(_id in path("drafts.**"))]{name,website,"description":pt::text(description)}`,
      Companies
    );
    return [
      ...listed.map(({ description, name, website }) => ({
        description: description ?? undefined,
        name,
        website: website ?? undefined,
      })),
      ...(yield* consider("https://jobs.lsvp.com", "lightspeed")),
    ];
  }),
};
