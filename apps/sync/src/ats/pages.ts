import { oneLine } from "@portfolio/core/text";
import { Effect } from "effect";
import { decodeHTML } from "entities";

import { SentAgainAfter, fetchPage, isRefusal, missing } from "../http.ts";
import { incremental } from "./connector.ts";
import type { Ats, Page, Posting } from "./connector.ts";
import { asHtml, jobPostingsIn, stated } from "./structured.ts";
import { cardsOn, jobIn, writtenOn } from "./written.ts";
import type { Told } from "./written.ts";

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
            id: own ?? title,
            title,
            url: own ?? url,
          },
        ]
      : [];
  });

type Links = (link: URL, listing: URL) => boolean;

export const jobsListedOn = (pages: readonly Page[], isJob: Links) => {
  const listed = pages.flatMap((page) => {
    const listing = new URL(page.url);
    const linked = linksOn(page)
      .filter((link) => isJob(link, listing) && !NUMBERED.test(link.pathname))
      .map((link) => ({ id: withoutFragment(link) }));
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

const readPage = (url: string) =>
  fetchPage(url).pipe(Effect.provideService(SentAgainAfter, "5 seconds"));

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

const NO_JOB: Told = {
  department: "",
  locations: [],
  pay: [],
  title: "",
  workplace: null,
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
        jobsListedOn(pages, isJob)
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
      const [posting] = statedOn(page);
      const address = { id: job.id, url: job.id };
      if (posting && posting.description.length >= SHORTEST_DESCRIPTION) {
        return { ...posting, ...address };
      }
      const written = writtenOn(page);
      const told = posting ?? jobIn(written);
      return told
        ? { ...told, ...address, description: asHtml(written.text) }
        : { ...NO_JOB, ...address, description: "" };
    })
  );
