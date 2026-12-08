import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, statusOf, text } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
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

const website = (slug: string) =>
  fetchText(`${SITE}/companies/${slug}/`).pipe(
    Effect.map(
      (html) => load(html)("a.profile__link").attr("href") || undefined
    )
  );

export const salesforceVentures: VcConnector = {
  investor: investor("Salesforce Ventures", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const companies = yield* wordpress(
      SITE,
      "companies",
      "slug,title,excerpt,class_list",
      Company
    );
    const websites = yield* remembered(
      "salesforce-ventures",
      companies.map(({ slug }) => slug),
      Schema.String,
      website
    );
    return companies.map(({ class_list, excerpt, slug, title }) => ({
      description: text(excerpt.rendered),
      name: text(title.rendered),
      status: statusOf(
        class_list.find((name) => name.startsWith(STATUS))?.slice(STATUS.length)
      ),
      website: websites.get(slug) ?? undefined,
    }));
  }),
};
