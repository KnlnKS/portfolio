import { Effect, Schema } from "effect";

import { linkOn, siteOnly, statusOf, text } from "./connector.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://salesforceventures.com";

const Rendered = Schema.Struct({ rendered: Schema.String });
const Company = Schema.Struct({
  class_list: Schema.Array(Schema.String),
  excerpt: Rendered,
  slug: Schema.String,
  title: Rendered,
});

const STATUS = "company_status-";
const profile = linkOn("a.profile__link");

export const salesforceVentures = siteOnly("Salesforce Ventures", SITE, {
  listed: wordpress(
    SITE,
    "companies",
    "slug,title,excerpt,class_list",
    Company
  ).pipe(
    Effect.map((companies) =>
      companies.map(({ class_list, excerpt, slug, title }) => ({
        description: text(excerpt.rendered),
        key: slug,
        name: text(title.rendered),
        status: statusOf(
          class_list
            .find((name) => name.startsWith(STATUS))
            ?.slice(STATUS.length)
        ),
      }))
    )
  ),
  website: (slug) => profile(`${SITE}/companies/${slug}/`),
});
