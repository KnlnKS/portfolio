import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, text } from "./connector.ts";
import type { VcConnector } from "./connector.ts";
import { wordpress } from "./wordpress.ts";

const SITE = "https://salesforceventures.com";

const Rendered = Schema.Struct({ rendered: Schema.String });
const Company = Schema.Struct({
  excerpt: Rendered,
  slug: Schema.String,
  title: Rendered,
});

const website = (slug: string) =>
  fetchText(`${SITE}/companies/${slug}/`).pipe(
    // A company without a website still has the link, pointing nowhere.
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
      "slug,title,excerpt",
      Company
    );
    // The API leaves the website out; only each company's page shows it.
    const websites = yield* remembered(
      "salesforce-ventures",
      companies.map(({ slug }) => slug),
      website
    );
    return companies.map(({ excerpt, slug, title }) => ({
      description: text(excerpt.rendered),
      name: text(title.rendered),
      website: websites[slug] ?? undefined,
    }));
  }),
};
