import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Effect } from "effect";

import { broken, fetchPage, isRefusal } from "../http.ts";
import { incremental, unaddressed } from "./connector.ts";
import type { Page } from "./connector.ts";
import { asHtml } from "./structured.ts";
import { writtenOn } from "./written.ts";

const ORIGIN = "https://www.care.com";
export const CARE_BOARD = `${ORIGIN}/careers`;

const links = ({ html }: Page) => {
  const $ = load(html);
  return $('a[href*="/vis/careers/"]')
    .toArray()
    .flatMap((node) => {
      const url = URL.parse($(node).attr("href") ?? "", ORIGIN);
      return url?.origin === ORIGIN
        ? [{ url, label: oneLine($(node).text()) }]
        : [];
    });
};

const jobsIn = (page: Page) => {
  const anchors = links(page);
  const places = anchors
    .filter(({ url }) => url.pathname.startsWith("/vis/careers/location/"))
    .map(({ label }) => label)
    .toSorted((a, b) => b.length - a.length);
  return anchors.flatMap(({ url, label }) => {
    if (!url.pathname.startsWith("/vis/careers/job/")) {
      return [];
    }
    const place = places.find((city) => label.endsWith(city));
    const title = place ? label.slice(0, -place.length).trim() : label;
    return [{ id: url.href, title, place }];
  });
};

const departments = Effect.fnUntraced(function* departments(board: string) {
  const teams = links(yield* fetchPage(board)).filter(({ url }) =>
    url.pathname.startsWith("/vis/careers/department/")
  );
  if (!teams.length) {
    return yield* broken(board, "No corporate departments found");
  }
  const open = new Set(
    teams
      .filter(({ label }) => /[1-9]\d*\s*openings?\b/iu.test(label))
      .map(({ url }) => url.href)
  );
  const jobs = yield* Effect.forEach(
    open,
    Effect.fnUntraced(function* openings(url) {
      const listed = jobsIn(yield* fetchPage(url));
      if (!listed.length) {
        return yield* broken(
          url,
          "Department advertised openings but supplied no job links"
        );
      }
      return listed;
    }),
    { concurrency: 2 }
  );
  return [...new Map(jobs.flat().map((job) => [job.id, job])).values()];
});

export const carePostings = incremental(
  "careers",
  departments,
  (_board, job) =>
    fetchPage(job.id).pipe(
      Effect.map((page) => ({
        id: job.id,
        url: job.id,
        title: job.title,
        description: asHtml(writtenOn(page).text),
        department: "",
        locations: job.place ? [unaddressed(job.place)] : [],
        pay: [],
        workplace: null,
      }))
    ),
  isRefusal
);
