import { CompanyStatus } from "@portfolio/core/domain";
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
  class_list: Schema.Array(Schema.String),
  excerpt: Rendered,
  slug: Schema.String,
  title: Rendered,
});

const EXITS: Record<string, CompanyStatus> = {
  Acquired: "acquired",
  Public: "public",
};

const profile = (slug: string) =>
  fetchText(`${SITE}/companies/${slug}/`).pipe(
    Effect.map((html) => load(html))
  );

const website = (slug: string) =>
  profile(slug).pipe(
    // A company without a website still has the link, pointing nowhere.
    Effect.map(($) => $("a.profile__link").attr("href") || undefined)
  );

// A page's "Status" is Acquired, Public or Private; a few name only a buyer.
const exit = (slug: string) =>
  profile(slug).pipe(
    Effect.map(($) => {
      const fact = (title: string) =>
        $(`.profile-more-info-subtitle:contains("${title}")`).next().text();
      return fact("Acquired By") ? "acquired" : EXITS[fact("Status").trim()];
    })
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
    // The API leaves the website out; only each company's page shows it.
    const websites = yield* remembered(
      "salesforce-ventures",
      companies.map(({ slug }) => slug),
      Schema.String,
      website
    );
    // The API says who exited; only each company's page says how.
    const exits = yield* remembered(
      "salesforce-ventures-exits",
      companies
        .filter((company) =>
          company.class_list.includes("company_status-exited")
        )
        .map(({ slug }) => slug),
      CompanyStatus,
      exit
    );
    return companies.map(({ class_list, excerpt, slug, title }) => ({
      description: text(excerpt.rendered),
      name: text(title.rendered),
      status: class_list.includes("company_status-active")
        ? "active"
        : (exits.get(slug) ?? undefined),
      website: websites.get(slug) ?? undefined,
    }));
  }),
};
