import { Effect, Schema } from "effect";

import { decodeFrom, fetchMatch } from "../http.ts";
import { investor } from "./connector.ts";
import type { PortfolioCompany, VcConnector } from "./connector.ts";

const SITE = "https://www.zeevventures.com/";

const Widget = Schema.StringFromBase64.pipe(
  Schema.decodeTo(
    Schema.fromJsonString(
      Schema.Struct({
        companies: Schema.Array(
          Schema.Struct({
            exited: Schema.optional(Schema.Boolean),
            name: Schema.String,
            website: Schema.String,
          })
        ),
      })
    )
  )
);

export const zeev: VcConnector = {
  investor: investor("Zeev Ventures", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const config = yield* fetchMatch(SITE, /data-widget-config="([^"]+)"/u);
    const { companies } = yield* decodeFrom(SITE, Widget)(config);
    return companies.map(({ exited, name, website }): PortfolioCompany => ({
      name,
      status: exited ? undefined : "private",
      website,
    }));
  }),
};
