import { describe, expect, it } from "@effect/vitest";
import { decodeDirectory, encodeDirectory } from "@portfolio/core/companies";
import { Effect } from "effect";

import { sitemapOf } from "../sitemap.ts";
import { SITE } from "../src/routes.ts";

const company = (slug: string, newestHour: number) => ({
  description: "",
  domain: `${slug}.com`,
  investors: [],
  jobs: 1,
  logo: false,
  name: slug,
  newestHour,
  slug,
  status: "private" as const,
});

describe("sitemapOf", () => {
  it.effect(
    "lists both lists and every company, dated by its newest posting where one is dated",
    () =>
      Effect.gen(function* mapped() {
        const { buffer } = encodeDirectory(
          [],
          [company("linear", 0), company("ramp", 499_000)]
        );
        const xml = yield* sitemapOf(decodeDirectory(buffer));

        expect(
          Array.from(
            xml.matchAll(
              /<url><loc>(.*?)<\/loc>(?:<lastmod>(.*?)<\/lastmod>)?<\/url>/gu
            ),
            ([, page, changed]) => [page, changed]
          )
        ).toStrictEqual([
          [`${SITE}/`, undefined],
          [`${SITE}/companies`, undefined],
          [`${SITE}/companies/linear`, undefined],
          [`${SITE}/companies/ramp`, "2026-12-04T16:00:00.000Z"],
        ]);
      })
  );
});
