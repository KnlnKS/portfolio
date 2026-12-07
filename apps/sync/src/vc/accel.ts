import type { CompanyStatus } from "@portfolio/core/domain";
import { Effect, Schema } from "effect";

import { maybe } from "../http.ts";
import { investor, withBoard } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { getro } from "./getro.ts";
import { sanity } from "./sanity.ts";

const EXITS: Readonly<Record<string, CompanyStatus>> = {
  acquired: "acquired",
  ipo: "public",
  spac: "public",
};

const Companies = Schema.Array(
  Schema.Struct({
    active: Schema.Boolean,
    description: maybe(Schema.String),
    exit: maybe(Schema.String),
    name: Schema.String,
    website: maybe(Schema.String),
  })
);

export const accel: VcConnector = {
  investor: investor("Accel", "https://www.accel.com"),
  portfolio: Effect.gen(function* portfolio() {
    const listed = (yield* sanity(
      "458oembh",
      `*[_type=="company" && archived != true]{name,"active":currentStatus,"description":pt::text(shortDescription[0..0]),"exit":coalesce(secondaryExitType,firstExitType),"website":websiteUrl}`,
      Companies
    )).map(({ active, description, exit, name, website }) => ({
      description: description ?? undefined,
      name,
      status:
        EXITS[exit?.trim().toLowerCase() ?? ""] ??
        (active ? "active" : undefined),
      website: website ?? undefined,
    }));
    return withBoard(listed, yield* getro(8672));
  }),
};
