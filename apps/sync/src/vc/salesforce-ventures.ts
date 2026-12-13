import { CompanyStatus } from "@portfolio/core/domain";
import { load } from "cheerio";
import { Effect, Schema } from "effect";

import { fetchText } from "../http.ts";
import { remembered } from "../store.ts";
import { investor, lookedUp, profileOn, statusOf, text } from "./connector.ts";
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
const pageOf = (slug: string) => `${SITE}/companies/${slug}/`;
const profile = profileOn("a.profile__link");

const statusIn = (classes: readonly string[]) =>
  classes.find((name) => name.startsWith(STATUS))?.slice(STATUS.length);

const exitOn = (slug: string) =>
  fetchText(pageOf(slug)).pipe(
    Effect.map((html) => {
      const $ = load(html);
      const fact = (title: string) =>
        $(`.profile-more-info-subtitle:contains("${title}")`).next().text();
      return fact("Acquired By") ? "acquired" : statusOf(fact("Status"));
    })
  );

const listed = Effect.gen(function* listed() {
  const companies = yield* wordpress(
    SITE,
    "companies",
    "slug,title,excerpt,class_list",
    Company
  );
  const exits = yield* remembered(
    "salesforce-ventures-exits",
    companies
      .filter(({ class_list }) => statusIn(class_list) === "exited")
      .map(({ slug }) => slug),
    CompanyStatus,
    exitOn
  );
  return companies.map(({ class_list, excerpt, slug, title }) => ({
    description: text(excerpt.rendered),
    key: slug,
    name: text(title.rendered),
    status: exits.get(slug) ?? statusOf(statusIn(class_list)),
  }));
});

const firm = investor("Salesforce Ventures", SITE);

export const salesforceVentures: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, (slug) => profile(pageOf(slug))),
};
