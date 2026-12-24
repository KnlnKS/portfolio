import type { decodeDirectory } from "@portfolio/core/companies";
import { HOUR_MILLIS } from "@portfolio/core/domain";
import { stringAt } from "@portfolio/core/table";
import { DateTime, Effect } from "effect";
import { ErrorLevel, SitemapStream, streamToPromise } from "sitemap";

import { PRERENDERED } from "./src/pages.ts";
import { AppRoute } from "./src/routes.ts";

export const SITE = "https://portfolio.kunalan-k-subagaran.workers.dev";
export const SITEMAP = "/sitemap.xml";

export const ROBOTS = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}${SITEMAP}\n`;

const changedAt = (hour = 0) =>
  hour > 0 && {
    lastmod: DateTime.formatIso(DateTime.makeUnsafe(hour * HOUR_MILLIS)),
  };

export const sitemapOf = ({
  count,
  newestHour,
  slug,
}: Pick<
  ReturnType<typeof decodeDirectory>,
  "count" | "newestHour" | "slug"
>) => {
  const pages = [
    ...PRERENDERED.map((url) => ({ url })),
    ...Array.from({ length: count }, (_, at) => ({
      ...changedAt(newestHour[at]),
      url: AppRoute.Company.href({ params: { slug: stringAt(slug, at) } }),
    })),
  ];
  return Effect.promise(() => {
    const sitemap = new SitemapStream({
      hostname: SITE,
      level: ErrorLevel.THROW,
      xmlns: { image: false, news: false, video: false, xhtml: false },
    });
    const xml = streamToPromise(sitemap);
    for (const page of pages) {
      sitemap.write(page);
    }
    sitemap.end();
    return xml.then(String);
  });
};
