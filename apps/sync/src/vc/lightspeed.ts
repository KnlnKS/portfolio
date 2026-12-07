import type { CompanyStatus } from "@portfolio/core/domain";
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

const STATUS: Record<string, CompanyStatus> = {
  acquired: "acquired",
  private: "active",
  public: "public",
  spac: "public",
};

export const lightspeed: VcConnector = {
  investor: investor("Lightspeed", "https://lsvp.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = (yield* sanity(
      "o3nypcvy",
      `*[_type=="company" && !(_id in path("drafts.**"))]{name,status,website,"description":pt::text(description)}`,
      Companies
    )).map(({ description, name, status, website }) => ({
      description: description ?? undefined,
      name,
      status: STATUS[status ?? ""],
      website: website ?? undefined,
    }));
    return withStatus(
      [...listed, ...(yield* consider("https://jobs.lsvp.com", "lightspeed"))],
      listed
    );
  }),
};
