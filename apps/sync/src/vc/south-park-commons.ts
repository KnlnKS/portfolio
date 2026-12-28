import { Array as Arr, Effect, Schema } from "effect";

import { fetchJson, inlined } from "../http.ts";
import { hintsOf, investor, lookedUp, profileOn } from "./connector.ts";
import type { Listed, VcConnector } from "./connector.ts";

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
const Hiring = Schema.Struct({
  companies: Schema.Array(
    Schema.Struct({ companyDomain: Schema.String, companySlug: Schema.String })
  ),
  jobs: Schema.Array(
    Schema.Struct({ company: Schema.Int, url: Schema.String })
  ),
});

const listed = Effect.zipWith(
  inlined(
    `${SITE}/companies`,
    /id="company-data">(.*?)<\/script>/su,
    Companies
  ),
  fetchJson(`${SITE}/jobs-data.json`, Hiring),
  (companies, hiring) => {
    const jobs = Arr.groupBy(
      hiring.jobs,
      ({ company }) => hiring.companies[company]?.companySlug ?? ""
    );
    const domains = new Map(
      hiring.companies.map((at) => [at.companySlug, at.companyDomain])
    );
    return companies.map(({ bio, name, slug, stageRank }): Listed => ({
      description: bio,
      hints: hintsOf(jobs[slug]),
      key: slug,
      name,
      status: stageRank === ACQUIRED ? "acquired" : undefined,
      website: domains.get(slug),
    }));
  },
  { concurrent: true }
);

const firm = investor("South Park Commons", SITE);
const profile = profileOn(
  '[data-section="company-hero"] a:contains("Website")'
);

export const southParkCommons: VcConnector = {
  investor: firm,
  portfolio: lookedUp(firm, listed, (slug) =>
    profile(`${SITE}/companies/${slug}`)
  ),
};
