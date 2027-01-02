import { oneLine } from "@portfolio/core/text";
import { load } from "cheerio";
import { Effect } from "effect";
import { decodeHTML } from "entities";

import {
  SentAgainAfter,
  broken,
  fetchPage,
  isRefusal,
  missing,
} from "../http.ts";
import { incremental, unaddressed } from "./connector.ts";
import type { Ats, Page, Posting } from "./connector.ts";
import { asHtml, jobPostingsIn, stated } from "./structured.ts";
import { isListOfFacts } from "./written-place.ts";
import { cardsOn, jobIn, writtenOn } from "./written.ts";

const HREF = /<a\b[^>]*?\bhref=["']?([^"'\s>]+)/giu;
const NUMBERED = /\/page\/\d+\/?$/u;
const SHORTEST_DESCRIPTION = 500;
const MOST_PAGES = 50;

const linksOn = ({ html, url: base }: Page) =>
  Array.from(html.matchAll(HREF), ([, href = ""]) =>
    URL.parse(decodeHTML(href), base)
  ).filter((link) => link !== null);

const withoutFragment = ({ href }: URL) => href.replace(/#.*$/u, "");
const withoutSlash = ({ pathname }: URL) => pathname.replace(/\/$/u, "");

const statedOn = ({ html, url }: Page): readonly Posting[] =>
  jobPostingsIn(html).flatMap((posted) => {
    const title = oneLine(decodeHTML(posted.title ?? ""));
    const own = URL.parse(posted.url ?? "")?.href;
    return title
      ? [
          {
            ...stated(posted),
            department: "",
            id: own ?? posted.identifier?.value ?? title,
            requisition: posted.identifier?.value,
            title,
            url: own ?? url,
          },
        ]
      : [];
  });

type Links = (link: URL, listing: URL) => boolean;

const locationsOn = ({ html, url }: Page, jobs: ReadonlySet<string>) => {
  const $ = load(html);
  const places = new Map<string, string>();
  for (const anchor of $("a[href]")) {
    const link = $(anchor);
    const target = URL.parse(link.attr("href") ?? "", url);
    if (!target || !jobs.has(withoutFragment(target))) {
      continue;
    }
    const named =
      link.closest("[data-location]").attr("data-location") ??
      link
        .find('[id$="-location"], [class*="_location__"], .location')
        .first()
        .text();
    const place = oneLine(
      named ||
        (link.find("h3").length ? link.children("p:only-of-type").text() : "")
    );
    if (
      place &&
      (named || (/(?:,|^Remote\b)/iu.test(place) && isListOfFacts(place)))
    ) {
      places.set(withoutFragment(target), place);
    }
  }
  return places;
};

export const jobsListedOn = (
  pages: readonly Page[],
  isJob: Links,
  details = false
) => {
  const listed = pages.flatMap((page) => {
    const listing = new URL(page.url);
    const links = linksOn(page).filter(
      (link) => isJob(link, listing) && !NUMBERED.test(link.pathname)
    );
    const places =
      details && links.length
        ? locationsOn(page, new Set(links.map(withoutFragment)))
        : undefined;
    const linked = links.map((link) => {
      const id = withoutFragment(link);
      return { id, place: places?.get(id) };
    });
    const jobs = [...statedOn(page), ...linked];
    return jobs.length ? jobs : cardsOn(page);
  });
  return [...new Map(listed.map((job) => [job.id, job])).values()];
};

const nextAfter = (page: Page, listing: URL, number: number) =>
  linksOn(page).find((link) => {
    const path = withoutSlash(link);
    const start = withoutSlash(listing);
    return (
      link.origin === listing.origin &&
      (path === `${start}/page/${number}` ||
        (path === start && link.searchParams.get("page") === String(number)))
    );
  });

const INTERSTITIAL =
  /<title>\s*(?:one moment, please|just a moment)\.{0,3}\s*<\/title>/iu;

const readPage = (url: string) =>
  fetchPage(url).pipe(
    Effect.provideService(SentAgainAfter, "5 seconds"),
    Effect.filterOrFail(
      (page) => !INTERSTITIAL.test(page.html.slice(0, 4096)),
      () => broken(url, "Received an interstitial instead of a jobs page")
    )
  );

export const pagesOf = Effect.fnUntraced(function* pagesOf(url: string) {
  const first = yield* readPage(url);
  const listing = new URL(first.url);
  const pages = [first];
  let next = nextAfter(first, listing, 2);
  while (next && pages.length < MOST_PAGES) {
    const page = yield* readPage(next.href);
    pages.push(page);
    next = nextAfter(page, listing, pages.length + 1);
  }
  return pages;
});

const NO_JOB = {
  description: "",
  department: "",
  locations: [],
  pay: [],
  title: "",
  workplace: null,
};

const detailOn = (page: Page) => {
  const [posting] = statedOn(page);
  if (posting && posting.description.length >= SHORTEST_DESCRIPTION) {
    return posting;
  }
  const written = writtenOn(page);
  const told = posting ?? jobIn(written);
  return told ? { ...told, description: asHtml(written.text) } : NO_JOB;
};

export const jobPages = (
  ats: Ats,
  listing: (board: string) => string,
  isJob: Links
) =>
  incremental(
    ats,
    (board) =>
      Effect.map(pagesOf(listing(board)), (pages) =>
        jobsListedOn(pages, isJob, true)
      ),
    Effect.fnUntraced(function* detail(_board, job) {
      if ("title" in job) {
        return job;
      }
      const page = yield* readPage(job.id).pipe(
        Effect.catchIf(isRefusal, () =>
          Effect.fail(missing(job.id, "Nothing here: the page is refused"))
        )
      );
      const told = detailOn(page);
      return {
        ...told,
        id: job.id,
        url: job.id,
        locations:
          job.place &&
          !told.locations.some(({ name, address }) => name || address)
            ? job.place.split(/\s*[·|•]\s*/u).map(unaddressed)
            : told.locations,
      };
    })
  );
