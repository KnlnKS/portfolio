import { load } from "cheerio";
import { Array as Arr, Effect, Schema } from "effect";

import { capture, fetchText, parseJson } from "../http.ts";
import { remembered } from "../store.ts";
import { investor } from "./connector.ts";
import type { VcConnector } from "./connector.ts";

const SITE = "https://www.southparkcommons.com";
const HINTS = 5;

const Companies = Schema.Array(
  Schema.Struct({
    bio: Schema.String,
    name: Schema.String,
    slug: Schema.String,
    status: Schema.String,
  })
);
const Jobs = Schema.Array(
  Schema.Struct({
    companyDomain: Schema.String,
    companySlug: Schema.String,
    url: Schema.String,
  })
);

/** The JSON a page inlines for the grid it renders in the browser. */
const inlined = <A>(
  url: string,
  id: string,
  schema: Schema.Codec<A, unknown>
) =>
  fetchText(url).pipe(
    Effect.flatMap((html) =>
      capture(url, html, new RegExp(`id="${id}">(.*?)</script>`, "su"))
    ),
    Effect.flatMap(parseJson(url, schema))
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
      "company-data",
      Companies
    );
    const jobs = yield* inlined(`${SITE}/jobs`, "jobs-data", Jobs);
    const hiring = Arr.groupBy(jobs, ({ companySlug }) => companySlug);
    // A job names its company's domain and links to its ATS; companies that
    // are not hiring show their website only on their own page.
    const websites = yield* remembered(
      "south-park-commons",
      companies.map(({ slug }) => slug).filter((slug) => !(slug in hiring)),
      Schema.String,
      website
    );
    return companies.map(({ bio, name, slug, status }) => ({
      description: bio,
      hints: hiring[slug]?.slice(0, HINTS).map(({ url }) => url),
      name,
      // Every other status is a funding stage.
      status: status === "Acquired" ? ("acquired" as const) : undefined,
      website:
        hiring[slug]?.[0].companyDomain ?? websites.get(slug) ?? undefined,
    }));
  }),
};
