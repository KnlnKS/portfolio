import { STATUSES } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, withStatus } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { consider } from "./consider.ts";
import { sanity } from "./sanity.ts";

const Companies = Schema.Array(
  Schema.Struct({
    description: maybe(Schema.String),
    name: Schema.String,
    status: maybe(Schema.String),
    website: maybe(Schema.String),
  })
);

export const bessemer: VcConnector = {
  investor: investor("Bessemer", "https://www.bvp.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = (yield* sanity(
      "2e9xvz8g",
      `*[_type=="company"]{name,status,website,"description":shortDescription}`,
      Companies
    )).map(({ description, name, status, website }) => ({
      description: description ?? undefined,
      name,
      status: STATUSES.find((known) => known === status),
      website: website ?? undefined,
    }));
    return withStatus(
      [
        ...listed,
        ...(yield* consider("https://jobs.bvp.com", "bessemer-ventures")),
      ],
      listed
    );
  }),
};
