import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText } from "../http.ts";
import { investor, lookedUp, statusOf, text } from "./connector.ts";
import type { Profile, VcConnector } from "./connector.ts";
import { termIn, wordpress } from "./wordpress.ts";

const SITE = "https://salesforceventures.com";

const Rendered = Schema.Struct({ rendered: Schema.String });
const Company = Schema.Struct({
  class_list: Schema.Array(Schema.String),
  excerpt: Rendered,
  slug: Schema.String,
  title: Rendered,
});

const profile = (slug: string) =>
  fetchText(`${SITE}/companies/${slug}/`).pipe(
    Effect.map((html): Profile => {
      const $ = load(html);
      const fact = (title: string) =>
        $(`.profile-more-info-subtitle:contains("${title}")`).next().text();
      return {
        status: fact("Acquired By") ? "acquired" : statusOf(fact("Status")),
        website: $("a.profile__link").attr("href") || undefined,
      };
    })
  );

const listed = wordpress(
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
      status: statusOf(termIn(class_list, "company_status")),
    }))
  )
);

const firm = investor("Salesforce Ventures", SITE);

export const salesforceVentures: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, profile),
};
