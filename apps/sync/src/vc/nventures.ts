import { Effect, Schema } from "effect";

import { fetchJson } from "../http.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const Companies = Schema.Array(
  Schema.Struct({ companyName: Schema.String, websiteUrl: Schema.String })
);

export const nventures: VcConnector = {
  investor: investor(
    "NVentures",
    "https://www.nvidia.com/en-us/startups/nventures/"
  ),
  portfolio: fetchJson(
    "https://www.nvidia.com/content/dam/en-zz/nvidiaweb/startups/nventures/portfolio/companies.json",
    Companies
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ companyName, websiteUrl }) => ({
        name: companyName,
        website: websiteUrl,
      }))
    )
  ),
};
