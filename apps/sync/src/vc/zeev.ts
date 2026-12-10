import { Effect, Schema } from "effect";

import { capture, decodeFrom, fetchText } from "../http.ts";
import { aside, investor } from "./connector.ts";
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
  portfolio: fetchText(SITE).pipe(
    Effect.flatMap((html) =>
      capture(SITE, html, /data-widget-config="([^"]+)"/u)
    ),
    Effect.flatMap(decodeFrom(SITE, Widget)),
    Effect.map(({ companies }) =>
      companies.map(({ exited, name, website }): PortfolioCompany => ({
        name: aside(name).name,
        status: exited ? undefined : "active",
        website,
      }))
    )
  ),
};
