import { Effect, Schema } from "effect";

import { investor, text } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { wordpress } from "./wordpress.ts";

const Rendered = Schema.Struct({ rendered: Schema.String });
const Company = Schema.Struct({
  content: Rendered,
  profiles: Schema.String,
  title: Rendered,
});

export const foundersFund: VcConnector = {
  investor: investor("Founders Fund", "https://foundersfund.com"),
  portfolio: wordpress(
    "https://foundersfund.com",
    "company",
    "title,content,profiles",
    Company
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ content, profiles, title }) => ({
        description: text(content.rendered),
        name: text(title.rendered),
        website: /href="([^"]+)"[^>]*>\s*Website/u.exec(profiles)?.[1],
      }))
    )
  ),
};
