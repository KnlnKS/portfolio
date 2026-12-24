import { load } from "cheerio";
import { Array as Arr, Effect, Schema } from "effect";

import { fetchText, inlined } from "../http.ts";
import { remembered } from "../store.ts";
import { hintsOf, investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.southparkcommons.com";
const ACQUIRED = 8;

const Companies = Schema.Array(
  Schema.Struct({
    bio: Schema.String,
    name: Schema.String,
    slug: Schema.String,
    stageRank: Schema.Int,
  })
);
const Jobs = Schema.Array(
  Schema.Struct({
    companyDomain: Schema.String,
    companySlug: Schema.String,
    url: Schema.String,
  })
);

const website = (slug: string) =>
  fetchText(`${SITE}/companies/${slug}`).pipe(
    Effect.map((html) =>
      load(html)('[data-section="company-hero"] a:contains("Website")').attr(
        "href"
      )
    )
  );

export const southParkCommons: VcConnector = {
  investor: investor("South Park Commons", SITE),
  portfolio: Effect.gen(function* portfolio() {
    const companies = yield* inlined(
      `${SITE}/companies`,
      /id="company-data">(.*?)<\/script>/su,
      Companies
    );
    const jobs = yield* inlined(
      `${SITE}/jobs`,
      /id="jobs-data">(.*?)<\/script>/su,
      Jobs
    );
    const hiring = Arr.groupBy(jobs, ({ companySlug }) => companySlug);
    const websites = yield* remembered(
      "south-park-commons",
      companies.map(({ slug }) => slug).filter((slug) => !(slug in hiring)),
      Schema.String,
      website
    );
    return companies.map(({ bio, name, slug, stageRank }) => ({
      description: bio,
      hints: hintsOf(hiring[slug]),
      name,
      status: stageRank === ACQUIRED ? "acquired" : undefined,
      website:
        hiring[slug]?.[0].companyDomain ?? websites.get(slug) ?? undefined,
    }));
  }),
};
